"""One thankful video a month. The files are the record: data/videos/2027-01.mp4.

They stay out of the plan, so merging, autosave or restoring a snapshot can never lose one.
Nothing is erased on replace or remove: it moves to videos/removed until you delete it for good.
"""
import os
import re
import secrets
import shutil
import threading
import time
import zlib

import disk

VIDEO_BYTES = 4_000_000_000
CHUNK = 262144
TYPES = {"mp4": "video/mp4", "mov": "video/mp4", "webm": "video/webm"}  # Chrome plays .mov only when called mp4
NAME = re.compile(r"(20[0-9][0-9]-(?:0[1-9]|1[0-2]))\.(mp4|mov|webm)")
KEY = re.compile(r"20[0-9][0-9]-(?:0[1-9]|1[0-2])")
REMOVED = re.compile(r"(20[0-9][0-9]-(?:0[1-9]|1[0-2]))\.[0-9a-f]{16}\.(mp4|mov|webm)")
ENTRY = re.compile(r"videos/" + NAME.pattern)
NOT_VIDEO = (b"heic", b"heix", b"mif1", b"msf1", b"avif", b"M4A ", b"M4B ")


def boxes(handle, start, end):
    """The boxes an MP4 or MOV file is made of: (kind, offset, header size, end)."""
    while end - start >= 8:
        handle.seek(start)
        head = handle.read(16)
        size, kind, header = int.from_bytes(head[:4], "big"), head[4:8], 8
        if size == 1 and len(head) == 16:
            size, header = int.from_bytes(head[8:16], "big"), 16
        elif size == 0:
            if head[:8] == bytes(8):
                return  # QuickTime ends some lists with zeroes
            size = end - start
        if size < header or start + size > end:
            raise ValueError("That video is incomplete or damaged")
        yield kind, start, header, start + size
        start += size


def identify(handle, size):
    handle.seek(0)
    head = handle.read(4096)
    if head[:4] == b"\x1a\x45\xdf\xa3" and (b"webm" in head[:64] or b"matroska" in head[:64]):
        return "webm"
    if head[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free"):
        brand = head[8:12] if head[4:8] == b"ftyp" else b"qt  "
        if brand not in NOT_VIDEO and any(kind == b"moov" for kind, _, _, _ in boxes(handle, 0, size)):
            return "mov" if brand == b"qt  " else "mp4"
    raise ValueError("That is not a video Goalbook can store. Use MP4, MOV or WebM")


def remove_tags(handle, size):
    """Blanks the boxes phones write location into, without moving a byte of picture or sound."""
    found = []

    def look(start, end, inside=b""):
        for kind, at, header, stop in boxes(handle, start, end):
            if kind in (b"udta", b"meta", b"uuid"):
                found.append((at, header, stop))
            elif (inside, kind) in ((b"", b"moov"), (b"moov", b"trak")):
                look(at + header, stop, kind)

    look(0, size)
    for at, header, stop in found:
        handle.seek(at + 4)
        handle.write(b"free")
        handle.seek(at + header)
        left = stop - at - header
        while left:
            left -= handle.write(bytes(min(left, CHUNK)))


class Videos:
    def __init__(self, folder):
        self.folder = folder
        self.trash = folder / "removed"
        self.lock = threading.RLock()
        if folder.is_dir():
            for item in folder.glob("*.part"):  # an upload that a restart cut short
                item.unlink()

    def current(self, key):
        if not KEY.fullmatch(key):
            return None
        for kind in TYPES:
            path = self.folder / ("%s.%s" % (key, kind))
            if path.is_file():
                return path
        return None

    def listing(self, year):
        found = {}
        if not self.folder.is_dir():
            return found
        with self.lock:
            for path in self.folder.iterdir():
                match = NAME.fullmatch(path.name)
                if match and match.group(1).startswith("%d-" % year):
                    info = path.stat()
                    found[match.group(1)[5:]] = {"v": "%x-%x" % (info.st_mtime_ns, info.st_size), "size": info.st_size}
        return found

    def everything(self, years):
        if not self.folder.is_dir():
            return []
        return sorted(path for path in self.folder.iterdir() if NAME.fullmatch(path.name) and int(path.name[:4]) in years)

    def set_aside(self, key):
        """Returns the name that brings the moved video back."""
        last = None
        while True:
            path = self.current(key)
            if path is None:
                return last
            self.trash.mkdir(exist_ok=True, mode=0o700)
            last = "%s.%s.%s" % (key, secrets.token_hex(8), path.suffix[1:])
            os.utime(str(path))  # the file's time becomes the moment of removal
            os.replace(str(path), str(self.trash / last))

    def save(self, stream, size, key, replace=True, allowed=lambda: True):
        if not KEY.fullmatch(key):
            raise ValueError("Choose a month")
        if not 0 < size <= VIDEO_BYTES:
            raise ValueError("That video is empty or larger than 4 GB")
        self.folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        if shutil.disk_usage(str(self.folder)).free < size + 200_000_000:
            raise ValueError("There isn't enough free disk space for that video")
        temp = self.folder / (secrets.token_hex(8) + ".part")
        try:
            with open(os.open(str(temp), os.O_RDWR | os.O_CREAT | os.O_EXCL, 0o600), "w+b") as out:
                left = size
                while left:
                    chunk = stream.read(min(CHUNK, left))
                    if not chunk:
                        raise ValueError("The video did not finish uploading")
                    out.write(chunk)
                    left -= len(chunk)
                kind = identify(out, size)
                if kind != "webm":
                    remove_tags(out, size)
                disk.flush(out)
            with self.lock:
                if not allowed():  # checked last, because access may have ended during the upload
                    raise PermissionError("Phone access ended")
                if not replace and self.current(key):
                    raise ValueError("That month already has a video. Replace it on the laptop")
                replaced = self.set_aside(key)
                try:
                    os.replace(str(temp), str(self.folder / ("%s.%s" % (key, kind))))
                except OSError:
                    if replaced:
                        self.bring_back(key, replaced)
                    raise
            return replaced
        finally:
            if temp.exists():
                temp.unlink()

    def remove(self, key):
        with self.lock:
            return self.set_aside(key)

    def bring_back(self, key, name):
        match = REMOVED.fullmatch(name) if isinstance(name, str) else None
        if not match or match.group(1) != key:
            raise ValueError("That video can't be brought back")
        with self.lock:
            source = self.trash / name
            if not source.is_file():
                raise ValueError("That video was already restored or deleted for good")
            self.set_aside(key)
            os.replace(str(source), str(self.folder / ("%s.%s" % (key, match.group(2)))))

    def removed(self, grace):
        if not self.trash.is_dir():
            return []
        now = time.time()
        return [path for path in self.trash.iterdir() if REMOVED.fullmatch(path.name) and now - path.stat().st_mtime >= grace]

    def pack(self, archive, years):
        with self.lock:  # so none is replaced halfway through a backup
            for path in self.everything(years):
                archive.write(str(path), "videos/" + path.name)

    @staticmethod
    def entries(names, years):
        found = {}
        for name, entry in names.items():
            match = ENTRY.fullmatch(name)
            if match and int(match.group(1)[:4]) in years and entry.file_size <= VIDEO_BYTES and entry.compress_type in (0, 8):
                found[match.group(1)] = entry
        return found

    @staticmethod
    def check(archive, entry):
        with archive.open(entry) as part:
            while part.read(CHUNK):
                pass  # reading to the end checks the CRC

    def same(self, key, entry):
        path = self.current(key)
        if path is None or path.stat().st_size != entry.file_size:
            return False
        crc = 0
        with open(str(path), "rb") as source:
            for chunk in iter(lambda: source.read(CHUNK), b""):
                crc = zlib.crc32(chunk, crc)
        return crc == entry.CRC

    def restore(self, archive, entries):
        for key, entry in sorted(entries.items()):
            try:
                self.check(archive, entry)
            except Exception as error:
                if isinstance(error, OSError):
                    raise
                continue  # a damaged one was counted when the backup was checked
            if not self.same(key, entry):
                with archive.open(entry) as part:
                    self.save(part, entry.file_size, key)
