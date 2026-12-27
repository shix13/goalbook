"""Journal photos on disk, and backup files that carry every year, photo and video."""
import hashlib
import json
import os
import re
import secrets
import shutil
import time
import zipfile
import zlib

import disk
import videos

PHOTO_BYTES = 6_000_000
PLAN_BYTES = 32_000_000
ARCHIVE_BYTES = 200_000_000_000  # far above a decade of photos and videos
ENTRIES = 30000
CHUNK = 262144
PHOTO_ID = re.compile(r"[0-9a-f]{32}")
TOKEN = re.compile(r"[0-9a-f]{32}")
REMOVED_GRACE = 600  # seconds since removal, leaving room for Undo
PLAN_FILE = re.compile(r"(?:goalbook|years/20[0-9][0-9])\.json")


def name_of(raw):
    return hashlib.sha256(raw).hexdigest()[:32]


def is_jpeg(raw):
    return len(raw) <= PHOTO_BYTES and raw[:3] == b"\xff\xd8\xff" and raw[-2:] == b"\xff\xd9"


def without_metadata(raw):
    """Drops Exif, XMP, IPTC and comments, in case something other than our page did the upload."""
    out, at = bytearray(raw[:2]), 2
    while at + 4 <= len(raw) and raw[at] == 0xFF:
        marker = raw[at + 1]
        if marker == 0xDA:  # image data starts
            break
        size = int.from_bytes(raw[at + 2:at + 4], "big")
        if size < 2 or at + 2 + size > len(raw):
            break
        if marker not in (0xE1, 0xED, 0xFE):
            out += raw[at:at + 2 + size]
        at += 2 + size
    return bytes(out + raw[at:])


def photo_ids(state):
    return {photo["id"] for photos in (state or {}).get("photos", {}).values() for photo in photos}


class Photos:
    def __init__(self, folder):
        self.folder = folder
        self.incoming = folder.parent / "incoming"
        self.videos = videos.Videos(folder.parent / "videos")
        # Recordings are put here the moment they stop, so locking or closing can't lose one.
        self.unsaved = videos.Videos(folder.parent / "videos" / "unsaved")

    def path(self, key):
        return self.folder / (key + ".jpg")

    def intact(self, key):
        try:
            return name_of(self.path(key).read_bytes()) == key
        except OSError:
            return False

    def keep(self, raw, key):
        if self.intact(key):
            # Touched, so a photo being added again is never taken for a removed one.
            os.utime(str(self.path(key)))
            return key
        self.folder.mkdir(exist_ok=True, mode=0o700)
        disk.write(self.path(key), raw)
        return key

    def add(self, raw):
        if not is_jpeg(raw):
            raise ValueError("That is not a photo Goalbook can store")
        clean = without_metadata(raw)
        return self.keep(clean, name_of(clean))

    def read(self, key):
        if not PHOTO_ID.fullmatch(key) or not self.path(key).is_file():
            return None
        return self.path(key).read_bytes()

    def missing(self, states):
        keys = set().union(*[photo_ids(state) for state in states])
        return sum(1 for key in keys if not self.intact(key))

    def pack(self, states, main_year, target):
        """Writes a backup of every year to `target`, one photo at a time."""
        keys = set().union(*[photo_ids(state) for state in states.values()])
        with zipfile.ZipFile(str(target), "w", zipfile.ZIP_STORED, allowZip64=True) as archive:
            archive.writestr("goalbook.json", json.dumps(states[main_year], ensure_ascii=False).encode("utf-8"))
            for year, state in sorted(states.items()):
                archive.writestr("years/%d.json" % year, json.dumps(state, ensure_ascii=False).encode("utf-8"))
            for key in sorted(keys):
                if self.intact(key):
                    archive.write(str(self.path(key)), "photos/%s.jpg" % key)
            self.videos.pack(archive, states)

    def clear_incoming(self, older_than=0):
        if self.incoming.is_dir():
            for item in self.incoming.iterdir():
                if item.is_file() and time.time() - item.stat().st_mtime >= older_than:
                    item.unlink()

    def receive(self, stream, size):
        """Saves an uploaded backup beside the data until you confirm or it goes stale."""
        self.incoming.mkdir(exist_ok=True, mode=0o700)
        self.clear_incoming(3600)
        if shutil.disk_usage(str(self.incoming)).free < size * 2:
            raise ValueError("There isn't enough free disk space to restore that backup")
        token = secrets.token_hex(16)
        target = self.incoming / token
        try:
            with open(os.open(str(target), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as out:
                while size:
                    chunk = stream.read(min(CHUNK, size))
                    if not chunk:
                        raise ValueError("The backup did not finish uploading")
                    out.write(chunk)
                    size -= len(chunk)
        except BaseException:
            if target.exists():
                target.unlink()
            raise
        return token

    @staticmethod
    def read_entry(archive, entry, limit):
        if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) or entry.file_size > limit:
            raise ValueError("That is not a Goalbook backup")
        with archive.open(entry) as part:
            raw = part.read(limit + 1)
        if len(raw) > limit:
            raise ValueError("That backup is too large")
        return raw

    def open_backup(self, token, parse, validate, work):
        if not isinstance(token, str) or not TOKEN.fullmatch(token) or not (self.incoming / token).is_file():
            raise ValueError("Choose the backup file again")
        try:
            with zipfile.ZipFile(str(self.incoming / token)) as archive:
                entries = archive.infolist()
                if len(entries) > ENTRIES:
                    raise ValueError("That backup is too large")
                names = {e.filename: e for e in entries if not e.filename.startswith("__MACOSX/")}
                tops = [n[:-len("goalbook.json")] for n in names if re.fullmatch(r"([^/]+/)?goalbook\.json", n)]
                if len(tops) != 1:
                    raise ValueError("That is not a Goalbook backup")
                top, states, photos, clips = tops[0], {}, {}, {}
                for name, entry in names.items():
                    if not name.startswith(top):
                        continue
                    # Names are matched, never used as paths.
                    inner = name[len(top):]
                    match = re.fullmatch(r"photos/([0-9a-f]{32})\.jpg", inner)
                    if match:
                        photos[match.group(1)] = entry
                    elif videos.ENTRY.fullmatch(inner):
                        clips[inner] = entry
                    elif PLAN_FILE.fullmatch(inner):
                        state = validate(parse(self.read_entry(archive, entry, PLAN_BYTES)))
                        year = state.get("year", 2027)
                        if inner not in ("goalbook.json", "years/%d.json" % year) or (year in states and states[year] != state):
                            raise ValueError("Backup contains inconsistent years")
                        states[year] = state
                return work(archive, states, photos, videos.Videos.entries(clips, states))
        except (zipfile.BadZipFile, KeyError, IndexError, TypeError, AttributeError, RuntimeError,
                NotImplementedError, EOFError, OverflowError, zlib.error):
            raise ValueError("That is not a Goalbook backup, or it is damaged")

    def inspect(self, token, parse, validate):
        def work(archive, states, photos, clips):
            wanted = set().union(*[photo_ids(state) for state in states.values()])
            good = set()
            for key in wanted.intersection(photos):
                try:
                    if name_of(self.read_entry(archive, photos[key], PHOTO_BYTES)) == key:
                        good.add(key)
                except (zipfile.BadZipFile, zlib.error, EOFError):
                    pass  # counted below as missing
            whole = 0
            for entry in clips.values():
                try:
                    self.videos.check(archive, entry)
                    whole += 1
                except (zipfile.BadZipFile, zlib.error, EOFError):
                    pass
            return (states, len(good), sum(1 for key in wanted - good if not self.intact(key)),
                    {"videos": whole, "damagedVideos": len(clips) - whole})
        return self.open_backup(token, parse, validate, work)

    def stage_restore(self, token, parse, validate, staged):
        def work(archive, states, photos, clips):
            staged.videos.restore(archive, clips)
            for key in set().union(*[photo_ids(state) for state in states.values()]).intersection(photos):
                try:
                    raw = self.read_entry(archive, photos[key], PHOTO_BYTES)
                except (zipfile.BadZipFile, zlib.error, EOFError):
                    continue
                if name_of(raw) == key and is_jpeg(raw):
                    staged.keep(raw, key)
            return states
        return self.open_backup(token, parse, validate, work)

    def mark_removed(self, keys):
        """The file's time becomes the moment of removal."""
        for key in keys:
            try:
                os.utime(str(self.path(key)))
            except OSError:
                pass  # already gone

    def removed(self, states, keep=()):
        """Photos on disk that no year uses and that weren't removed just now."""
        if not self.folder.is_dir():
            return []
        used = set(keep).union(*[photo_ids(state) for state in states])
        now, found = time.time(), []
        for item in self.folder.iterdir():
            if item.suffix == ".jpg" and PHOTO_ID.fullmatch(item.stem) and item.stem not in used:
                if now - item.stat().st_mtime >= REMOVED_GRACE:
                    found.append(item)
        return found
