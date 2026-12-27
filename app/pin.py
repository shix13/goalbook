"""The PIN. It is checked here, by the server, so skipping the lock screen gets nothing.

Only a salted, slow hash is stored, in data/pin.json: outside the plan, so backups, restores and snapshots
never carry or change it. Whoever can delete that file can already read the data files, so deleting it is
the last way back in for a forgotten PIN.

The everyday way back in is the recovery code, shown once when the PIN is made. It is stored only as a slow
hash too, shares the PIN's wrong-guess waits, and works once: using it sets a new PIN and a new code.
"""
import hashlib
import hmac
import json
import math
import re
import secrets
import threading
import time

import disk

ROUNDS = 600000
CHOICES = (1, 5, 15, 30)  # minutes without activity
DEFAULT_MINUTES = 5
SLACK = 60  # the page locks on time; this only leaves it room to save first
CLOSING = 600  # a session that just ended may still hand in an unsaved recording, and nothing else
FREE_TRIES = 5
WAITS = (30, 60, 300, 900)
TICKET_SECONDS = 120
SESSIONS = 64
RELOAD_GRACE = 8  # seconds a session outlives its last page: long enough to reload or switch year
TICKETS = 5
FORMAT = re.compile(r"[0-9]{6}")
OLD_FORMAT = re.compile(r"[0-9]{4,12}")  # a PIN made before 2.9 still opens
RUNS = "01234567890123456789 98765432109876543210"
CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I to mix up
CODE_LENGTH = 12  # 60 bits: with the waits below, out of reach of guessing


def new_code():
    raw = "".join(secrets.choice(CODE_LETTERS) for _ in range(CODE_LENGTH))
    return "-".join(raw[i:i + 4] for i in range(0, CODE_LENGTH, 4))


def plain_code(value):
    """Forgives spaces, dashes and lower case."""
    if not isinstance(value, str) or len(value) > 60:
        return ""
    return re.sub(r"[^A-Z0-9]", "", value.upper())


class PinError(ValueError):
    def __init__(self, message, code=400, wait=0):
        super().__init__(message)
        self.code, self.wait = code, wait


def hashed(pin, salt, rounds):
    return hashlib.pbkdf2_hmac("sha256", pin.encode("ascii"), bytes.fromhex(salt), rounds).hex()


def check_new(pin):
    if not isinstance(pin, str) or not FORMAT.fullmatch(pin):
        raise PinError("Use exactly 6 digits")
    if len(set(pin)) == 1 or pin in RUNS:
        raise PinError("That one is too easy to guess. Avoid repeats and runs like 1234")


class Session:
    def __init__(self, key, owner, mark):
        self.key, self.owner, self.mark = key, owner, mark
        self.media = secrets.token_urlsafe(24)  # goes in photo and video addresses, and opens nothing else
        self.seen = time.time()
        self.ended = None
        self.tickets = []
        self.pages = set()
        self.left = None


class Lock:
    def __init__(self, path):
        self.path = path
        self.guessing = threading.Lock()  # one guess at a time, so parallel guesses can't slip past the wait
        self.guard = threading.RLock()
        self.sessions = {}
        self.missed = (None, 0, 0)  # kept here as well, in case the file can't be written

    def read(self):
        """None before a PIN exists, False when the file can't be trusted."""
        try:
            raw = self.path.read_bytes()
        except FileNotFoundError:
            return None
        except OSError:
            return False
        try:
            found = json.loads(raw.decode("utf-8"))
            good = (re.fullmatch(r"[0-9a-f]{32}", found["salt"]) and re.fullmatch(r"[0-9a-f]{64}", found["hash"]) and
                    type(found["rounds"]) is int and 100000 <= found["rounds"] <= 5000000 and found["minutes"] in CHOICES and
                    type(found["fails"]) is int and found["fails"] >= 0 and type(found["until"]) in (int, float) and
                    math.isfinite(found["until"]) and
                    ("rhash" not in found or (re.fullmatch(r"[0-9a-f]{32}", found.get("rsalt", "")) and re.fullmatch(r"[0-9a-f]{64}", found["rhash"]))))
        except (ValueError, KeyError, TypeError):
            return False
        return found if good else False

    def seal(self):
        """Encrypts what a failed save leaves in the browser. It is separate, so a PIN reset loses no draft."""
        path = self.path.with_name("draft.key")
        with self.guard:
            try:
                found = path.read_text(encoding="ascii")
                if re.fullmatch(r"[0-9a-f]{64}", found):
                    return found
            except (OSError, ValueError):
                pass
            try:
                found = secrets.token_hex(32)
                disk.write(path, found.encode("ascii"))
                return found
            except OSError:
                return None

    def write(self, record):
        disk.write(self.path, json.dumps(record).encode("utf-8"))

    def required(self):
        record = self.read()
        if record is None:
            raise PinError("Create a PIN on the laptop first", 409)
        if record is False:
            raise PinError("The PIN file can't be read. Use Forgot PIN to reset it", 503)
        return record

    def misses(self, record):
        fails, until = record["fails"], record["until"]
        if self.missed[0] == record["hash"]:
            fails, until = max(fails, self.missed[1]), max(until, self.missed[2])
        wait = min(until - time.time(), WAITS[-1])  # a clock set back can't lock you out for long
        return fails, max(0, math.ceil(wait))

    def verify(self, value, recovery=False):
        """The caller holds self.guessing. With recovery, value is the recovery code instead of the PIN."""
        record = self.required()
        latest = time.time() + WAITS[-1]
        if record["until"] > latest or self.missed[2] > latest:
            # The clock was set back. The longest wait starts from now, once.
            self.missed = (self.missed[0], self.missed[1], min(self.missed[2], latest))
            record["until"] = min(record["until"], latest)
            try:
                self.write(record)
            except OSError:
                pass
        fails, wait = self.misses(record)
        if wait:
            raise PinError("Too many wrong PINs", 429, wait)
        if recovery:
            code = plain_code(value)
            right = bool(code) and "rhash" in record and hmac.compare_digest(hashed(code, record["rsalt"], record["rounds"]), record["rhash"])
        else:
            right = isinstance(value, str) and OLD_FORMAT.fullmatch(value) and hmac.compare_digest(hashed(value, record["salt"], record["rounds"]), record["hash"])
        if right:
            self.missed = (None, 0, 0)
            learned = not recovery and len(value) == 6 and not record.get("six")
            if record["fails"] or learned:
                record.update(fails=0, until=0)
                if learned:
                    record["six"] = True  # lets the lock screen open on the sixth digit
                try:
                    self.write(record)
                except OSError:
                    pass  # a full disk must not keep the right PIN out
            return record
        fails += 1
        wait = WAITS[min(fails - FREE_TRIES, len(WAITS) - 1)] if fails >= FREE_TRIES else 0
        until = time.time() + wait if wait else 0
        self.missed = (record["hash"], fails, until)
        record.update(fails=fails, until=until)
        try:
            self.write(record)
        except OSError:
            pass  # self.missed still counts it
        if wait:
            raise PinError("Too many wrong PINs", 429, wait)
        raise PinError("That recovery code isn't right" if recovery else "Wrong PIN", 403)

    def open(self, record, owner):
        with self.guard:
            now = time.time()
            for key, old in list(self.sessions.items()):
                if (old.ended and now - old.ended > CLOSING) or now - old.seen > CHOICES[-1] * 60 + CLOSING:
                    del self.sessions[key]
            while len(self.sessions) >= SESSIONS:
                del self.sessions[min(self.sessions, key=lambda key: self.sessions[key].seen)]
            session = Session(secrets.token_urlsafe(32), owner, record["hash"])
            self.sessions[session.key] = session
        return {"key": session.key, "media": session.media, "minutes": record["minutes"], "seal": self.seal(), "six": record.get("six") is True}

    def create(self, value, minutes, owner):
        with self.guessing:
            if self.read() is not None:
                raise PinError("A PIN already exists. Reload and enter it", 409)
            check_new(value)
            if type(minutes) is not int or minutes not in CHOICES:
                raise PinError("Choose when to lock")
            salt = secrets.token_hex(16)
            record = {"salt": salt, "rounds": ROUNDS, "hash": hashed(value, salt, ROUNDS), "minutes": minutes, "fails": 0, "until": 0, "six": True}
            code = self.add_code(record)
            self.write(record)
            self.end_all()
            return dict(self.open(record, owner), recovery=code)

    @staticmethod
    def add_code(record):
        code = new_code()
        record["rsalt"] = secrets.token_hex(16)
        record["rhash"] = hashed(plain_code(code), record["rsalt"], record["rounds"])
        return code

    def recover(self, code, value, owner):
        """A forgotten PIN: the recovery code sets a new one. The code is used up and a new one is given."""
        with self.guessing:
            check_new(value)  # before the code is tried, so a weak new PIN doesn't cost a try
            record = self.required()
            if "rhash" not in record:
                raise PinError("This PIN has no recovery code. See Forgot PIN in docs/guide.txt", 409)
            record = self.verify(code, recovery=True)
            salt = secrets.token_hex(16)
            record.update(salt=salt, rounds=ROUNDS, hash=hashed(value, salt, ROUNDS), six=True)
            fresh = self.add_code(record)
            with self.guard:
                self.write(record)
                self.end_all()
            return dict(self.open(record, owner), recovery=fresh)

    def new_recovery(self, current):
        """Makes a new recovery code, and the old one stops working. Needs the PIN."""
        with self.guessing:
            if not current:
                raise PinError("Type your current PIN to make a recovery code")
            record = self.verify(current)
            code = self.add_code(record)
            self.write(record)
            return {"recovery": code}

    def unlock(self, value, owner):
        with self.guessing:
            return self.open(self.verify(value), owner)

    def change(self, current, new, minutes, session):
        with self.guessing:
            if type(minutes) is not int or minutes not in CHOICES:
                raise PinError("Choose when to lock")
            if current or new or minutes > self.required()["minutes"]:
                if not current:
                    raise PinError("Type your current PIN for that change")
                # Needed to change the PIN, and to make auto-lock slower.
                record = self.verify(current)
            else:
                record = self.required()
            if new:
                check_new(new)
                salt = secrets.token_hex(16)
                record.update(salt=salt, rounds=ROUNDS, hash=hashed(new, salt, ROUNDS), six=True)
            record["minutes"] = minutes
            with self.guard:  # no request may see the new PIN with the old sessions
                self.write(record)
                if new:
                    self.end_all(keep=session)
                    session.mark = record["hash"]
            return {"minutes": minutes}

    def find(self, value, owner, media=False, closing=False):
        if not value or not value.isascii():
            return None
        with self.guard:
            record = self.read()
            if not record:
                return None  # no PIN, or one deleted to reset it: nothing opens
            if media:
                found = next((s for s in self.sessions.values() if hmac.compare_digest(s.media, value)), None)
            else:
                found = self.sessions.get(value)
            if found is None or found.owner != owner or found.mark != record["hash"]:
                return None
            now = time.time()
            idle = now - found.seen  # wall clock, so time asleep counts
            closed = found.left is not None and now - found.left > RELOAD_GRACE
            if not found.ended and (closed or idle > record["minutes"] * 60 + SLACK or idle < -SLACK):
                found.ended = now
            if found.ended and not (closing and now - found.ended <= CLOSING):
                return None
            return found

    def touch(self, session):
        session.seen = time.time()

    def arrive(self, session, page):
        with self.guard:
            if isinstance(page, str) and 0 < len(page) <= 40 and len(session.pages) < 200:
                session.pages.add(page)
            session.left = None

    def leave(self, session, page):
        with self.guard:
            if page in session.pages:
                session.pages.remove(page)
                if not session.pages:
                    session.left = time.time()

    def end(self, session):
        session.ended = session.ended or time.time()
        session.tickets = []

    def end_all(self, keep=None):
        with self.guard:
            for session in self.sessions.values():
                if session is not keep:
                    self.end(session)

    def give_ticket(self, session):
        with self.guard:
            ticket = (secrets.token_urlsafe(24), time.time() + TICKET_SECONDS)
            session.tickets = (session.tickets + [ticket])[-TICKETS:]  # a double click asks twice
            return ticket[0]

    def take_ticket(self, value, owner):
        """A download link can't send a header, so it carries a pass that works once."""
        if not value or not value.isascii():
            return False
        with self.guard:
            for session in list(self.sessions.values()):
                for ticket in list(session.tickets):
                    if hmac.compare_digest(ticket[0], value) and self.find(session.key, owner) is session:
                        session.tickets.remove(ticket)
                        return time.time() <= ticket[1]
        return False

    def status(self, session):
        record = self.read()
        if record is None:
            return {"state": "new"}
        if record is False:
            return {"state": "damaged"}
        if session:
            idle = max(0, time.time() - session.seen)
            if idle <= record["minutes"] * 60:
                return {"state": "open", "minutes": record["minutes"], "media": session.media, "seal": self.seal(), "idle": idle, "recovery": "rhash" in record}
            self.end(session)
        return {"state": "locked", "wait": self.misses(record)[1], "recovery": "rhash" in record, "six": record.get("six") is True}
