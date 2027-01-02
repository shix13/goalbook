#!/usr/bin/env python3
"""Private, dependency-free local HTTP server for Goalbook 2027."""
import argparse
from contextlib import ExitStack, suppress
import tempfile
import datetime
import filecmp
import json
import math
import os
import pathlib
import re
import secrets
import socketserver
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

sys.dont_write_bytecode = True  # keep the app folder free of __pycache__
import disk
import media
import phone
import pin
import videos
import years

try:
    import fcntl
except ImportError:  # Windows releases byte-range locks when the handle closes.
    import msvcrt
    fcntl = None

VERSION = "2.13"  # keep in step with WANT in launch.sh
APP = pathlib.Path(__file__).resolve().parent
DEFAULT_DATA = pathlib.Path.home() / "Library/Application Support/Goal Tracker 2027/data"
MAX_BYTES = 8_000_000
FORMAT = 6  # raise whenever older code could misread what this code writes
SAVES_KEPT = 300
# Roomier than the screens allow, so merging two devices can never make a plan that won't save.
MOST_GOALS, MOST_PHOTOS, MOST_EVENTS, LONGEST_NOTE = 9000, 300, 3000, 500000
MONTHS = {"%02d" % n for n in range(1, 13)}
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2"}
FILES = ["index.html", "style.css", "core.js", "countries.js", "store.js", "sync.js", "art.js", "views.js", "memories.js", "years.js", "images.js", "pin.js", "pin.css", "videos.js", "letters.js", "phone-access.js", "vendor/qrcode.js", "extras.css", "rewards.js", "rewards.css", "tips.js", "week.js", "week.css", "accounts.js", "pet.js", "play.js", "pets/three.module.min.js", "pet.css", "calendar.js", "calendar.css", "pets/dog.webp", "pets/cat.webp", "pets/bird.webp", "pets/lizard.webp", "app.js", "icon.png",
         "fonts/body.woff2", "fonts/body-ext.woff2", "fonts/display.woff2", "fonts/display-ext.woff2"]
ASSETS = {"/" + name: name for name in FILES}
ASSETS["/"] = "index.html"
# All a phone can load before pairing, and all that "photos only" ever gets.
PHONE_PAGE = {"/": "phone.html", "/index.html": "phone.html"}
PHONE_PAGE.update(("/" + name, name) for name in ("phone.css", "phone.js", "core.js", "images.js", "art.js", "icon.png",
                                                  "fonts/body.woff2", "fonts/display.woff2"))
# All that answers without the PIN. Anything not named here needs it, including whatever is added later.
OPEN_GETS = {"/api/health", "/api/pin"}
OPEN_POSTS = {"/api/pin/setup", "/api/pin/unlock", "/api/pin/recover"}
BACKUP_NAME = re.compile(r"(daily|replace|upgrade|session|phone)-[0-9-]+\.json")
KEEP = {"daily": 30, "replace": 15, "session": 30, "phone": 30}
PLAN = 2
# One-time update of the starter plan: (id, wording it must still have, changes).
PLAN_EDITS = [
    ("goal-178", "Take an international or family vacation.", {"text": "Take my family on a trip to a new country.", "completes": ["goal-014", "goal-016"]}),
    ("goal-067", "Finish my first two books.", {"text": "Read two books.", "scope": "quarter", "period": "1", "category": "Milestone", "target": 2, "unit": "books"}),
    ("goal-109", "Finish two more books.", {"text": "Read two books.", "scope": "quarter", "period": "2", "category": "Milestone", "target": 2, "unit": "books"}),
    ("goal-180", "Finish remaining books.", {"text": "Read one book.", "scope": "quarter", "period": "4", "category": "Milestone", "target": 1, "unit": "books"}),
]


def today():
    return datetime.date.today()


def is_day(value, year):
    try:
        day = datetime.datetime.strptime(value, "%Y-%m-%d").date()
    except (ValueError, TypeError):
        return False
    return day.isoformat() == value and year - 1 <= day.year <= year + 1


def validate_extras(state, clean, year):
    if "photos" in state:
        photos = state["photos"]
        if not isinstance(photos, dict) or not set(photos).issubset(MONTHS):
            raise ValueError("Invalid photos")
        for items in photos.values():
            if not isinstance(items, list) or len(items) > MOST_PHOTOS:
                raise ValueError("Invalid photos")
            seen = set()
            for photo in items:
                if (not isinstance(photo, dict) or not set(photo).issubset({"id", "caption"}) or
                        not isinstance(photo.get("id"), str) or not media.PHOTO_ID.fullmatch(photo["id"]) or
                        photo["id"] in seen or not isinstance(photo.get("caption", ""), str) or len(photo.get("caption", "")) > 200):
                    raise ValueError("Invalid photo")
                seen.add(photo["id"])
        clean["photos"] = photos
    if "events" in state:
        events, seen = state["events"], set()
        if not isinstance(events, list) or len(events) > MOST_EVENTS:
            raise ValueError("Invalid dates")
        for event in events:
            if (not isinstance(event, dict) or not set(event).issubset({"id", "title", "date", "time", "done"}) or
                    not isinstance(event.get("id"), str) or not re.fullmatch(r"[A-Za-z0-9-]{1,80}", event["id"]) or event["id"] in seen or
                    not isinstance(event.get("title"), str) or not event["title"].strip() or len(event["title"]) > 160 or
                    not is_day(event.get("date"), year) or not isinstance(event.get("time", ""), str) or
                    not re.fullmatch(r"((?:[01][0-9]|2[0-3]):[0-5][0-9])?", event.get("time", "")) or
                    not isinstance(event.get("done", False), bool)):
                raise ValueError("Invalid date")
            seen.add(event["id"])
        clean["events"] = events
    if "accounts" in state:
        clean["accounts"] = validate_accounts(state["accounts"])
    if "daily" in state:
        clean["daily"] = validate_daily(state["daily"], year)
    if "weeks" in state:
        clean["weeks"] = validate_weeks(state["weeks"], year)
    if "pet" in state:
        clean["pet"] = validate_pet(state["pet"], year)
    return clean


def validate_accounts(accounts):
    """Optional lists behind the money totals, by month. "00" is the starting point."""
    if not isinstance(accounts, dict) or not set(accounts).issubset(MONTHS | {"00"}):
        raise ValueError("Invalid accounts")
    for period, kinds in accounts.items():
        if not isinstance(kinds, dict) or not set(kinds).issubset({"cash", "fund", "invested", "debt", "income", "added", "expenses"}) or ("expenses" in kinds and period != "00"):
            raise ValueError("Invalid accounts")
        for kind, items in kinds.items():
            if not isinstance(items, list) or len(items) > 200:  # roomier than the screen, for merging
                raise ValueError("Invalid accounts")
            seen = set()
            for item in items:
                if (not isinstance(item, dict) or set(item) - {"provider","color"} != {"id", "name", "amount"} or
                        item.get("color","") not in ("","teal","blue","plum","gold","coral") or
                        not isinstance(item.get("provider", ""), str) or len(item.get("provider", "")) > 60 or not isinstance(item["id"], str) or
                        not re.fullmatch(r"[A-Za-z0-9-]{1,80}", item["id"]) or item["id"] in seen or not isinstance(item["name"], str) or
                        not item["name"].strip() or len(item["name"]) > 40 or not is_number(item["amount"], -1e12 if kind == "cash" or (kind == "added" and period != "00") else 0, 1e12)):
                    raise ValueError("Invalid account")
                seen.add(item["id"])
    return accounts


PET_KINDS = {"dog", "cat", "bird", "lizard"}


def validate_pet(pet, year):
    """The companion: which one, its name, and per day which tasks fed it."""
    if not isinstance(pet, dict) or not set(pet).issubset({"kind", "name", "adopted", "days", "past"}):
        raise ValueError("Invalid pet")
    if pet.get("kind") not in PET_KINDS:
        raise ValueError("Invalid pet kind")
    name = pet.get("name", "")
    if not isinstance(name, str) or len(name) > 30:
        raise ValueError("Invalid pet name")
    if "adopted" in pet and not (isinstance(pet["adopted"], str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", pet["adopted"])):
        raise ValueError("Invalid pet date")
    if "past" in pet and not (type(pet["past"]) is int and 0 <= pet["past"] <= 1000000):
        raise ValueError("Invalid pet meals")
    days = pet.get("days", {})
    if not isinstance(days, dict) or len(days) > 1200:
        raise ValueError("Invalid pet days")
    for day, entry in days.items():
        if not is_day(day, year) or not isinstance(entry, dict) or not set(entry).issubset({"goal", "reflect", "fed"}):
            raise ValueError("Invalid pet day")
        if any(k in entry and not isinstance(entry[k], bool) for k in ("goal", "reflect")):
            raise ValueError("Invalid pet day")
        if "fed" in entry and not (type(entry["fed"]) is int and 0 <= entry["fed"] <= 3):
            raise ValueError("Invalid pet meals")
    return pet


ITEM_ID = re.compile(r"[A-Za-z0-9-]{1,80}")
WEEK_TEXT = {"wins", "top1", "top2", "top3"}
WEEK_FLAGS = {"done1", "done2", "done3", "checked"}


def validate_daily(daily, year):
    """Daily habits: a short list, and for each day which of them were done."""
    if not isinstance(daily, dict) or not set(daily).issubset({"habits", "days"}):
        raise ValueError("Invalid daily habits")
    habits, days, seen = daily.get("habits", []), daily.get("days", {}), set()
    if not isinstance(habits, list) or len(habits) > 30:
        raise ValueError("Invalid daily habits")
    for habit in habits:
        if (not isinstance(habit, dict) or not set(habit).issubset({"id", "text"}) or
                not isinstance(habit.get("id"), str) or not ITEM_ID.fullmatch(habit["id"]) or habit["id"] in seen or
                not isinstance(habit.get("text"), str) or not habit["text"].strip() or len(habit["text"]) > 120):
            raise ValueError("Invalid daily habit")
        seen.add(habit["id"])
    if not isinstance(days, dict) or len(days) > 1200:
        raise ValueError("Invalid daily log")
    for day, ticks in days.items():
        if (not is_day(day, year) or not isinstance(ticks, dict) or len(ticks) > 60 or
                not all(isinstance(k, str) and ITEM_ID.fullmatch(k) and v is True for k, v in ticks.items())):
            raise ValueError("Invalid daily log")
    return daily


def validate_weeks(weeks, year):
    """Weekly check-ins, by the Sunday that ends each week."""
    if not isinstance(weeks, dict) or len(weeks) > 120:
        raise ValueError("Invalid weeks")
    for day, week in weeks.items():
        if not is_day(day, year) or datetime.date.fromisoformat(day).weekday() != 6:
            raise ValueError("Invalid week")
        if not isinstance(week, dict) or not set(week).issubset(WEEK_TEXT | WEEK_FLAGS | {"rating"}):
            raise ValueError("Invalid week")
        for key, value in week.items():
            if key in WEEK_TEXT and (not isinstance(value, str) or len(value) > (4000 if key == "wins" else 200)):
                raise ValueError("Invalid week text")
            if key in WEEK_FLAGS and not isinstance(value, bool):
                raise ValueError("Invalid week")
            if key == "rating" and value is not None and (type(value) is not int or not 1 <= value <= 5):
                raise ValueError("Invalid week rating")
    return weeks


MONEY_FIELDS = {"income", "saved", "netWorth", "emergencyFund", "cash", "invested", "debt", "added"}
STARTING = {"fundStart", "cashStart", "investedStart", "debtStart", "investMonthly"}  # these may be zero
TARGETS = {"netWorth", "income", "expenses"}
PROFILE = {"name", "country", "currency", "welcome"}  # who the plan is for, set on the welcome screen
UNREADABLE = (ValueError, KeyError, TypeError, AttributeError, OverflowError, RecursionError)


def removes_content(before, after):
    """True when a write takes away several goals, any journal text, money, photos or dates."""
    kept = {g["id"] for g in after["goals"]}
    if sum(1 for g in before["goals"] if g["id"] not in kept) > 2:
        return True
    if any(len(after["notes"].get(m, "")) + 40 < len(text) for m, text in before["notes"].items()):
        return True
    if any(value is not None and after["finances"].get(m, {}).get(key) is None
           for m, entry in before["finances"].items() for key, value in entry.items()):
        return True
    if before.get("settings") and not after.get("settings"):
        return True
    if len(media.photo_ids(before) - media.photo_ids(after)) > 1:
        return True
    return len(before.get("events", [])) - len(after.get("events", [])) > 1


def is_number(value, low, high):
    return type(value) in (int, float) and low <= value <= high


def validate(state):
    """Accepts everything version 1 wrote, plus the optional fields added in 2.0."""
    if not isinstance(state, dict) or state.get("version") != 1:
        raise ValueError("Unsupported data format")
    year = state.get("year", years.FIRST)
    if type(year) is not int or not years.FIRST <= year <= years.LAST:
        raise ValueError("Invalid year")
    goals = state.get("goals")
    if not isinstance(goals, list) or len(goals) > MOST_GOALS:
        raise ValueError("Invalid goals")
    ids = set()
    for g in goals:
        if not isinstance(g, dict):
            raise ValueError("Invalid goal")
        key = g.get("id")
        if not isinstance(key, str) or not key or len(key) > 120 or key in ids:
            raise ValueError("Invalid or duplicate goal ID")
        ids.add(key)
        scope, period = g.get("scope"), g.get("period")
        if not ((scope == "annual" and period == str(year)) or
                (scope == "quarter" and period in ("1", "2", "3", "4")) or
                (scope in ("month", "habit") and period in MONTHS)):
            raise ValueError("Invalid goal period")
        if not isinstance(g.get("text"), str) or not g["text"].strip() or len(g["text"]) > 500:
            raise ValueError("Invalid goal text")
        if not isinstance(g.get("category"), str) or len(g["category"]) > 80 or not isinstance(g.get("done"), bool):
            raise ValueError("Invalid goal category or status")
        if "focus" in g and not isinstance(g["focus"], bool):
            raise ValueError("Invalid goal focus")
        if g.get("target") is not None and not is_number(g["target"], 0.01, 1e6):
            raise ValueError("Invalid goal target")
        if "progress" in g and not is_number(g["progress"], 0, 1e6):
            raise ValueError("Invalid goal progress")
        if g.get("rollup") not in (None, "habit", "quarter"):
            raise ValueError("Invalid goal roll-up")
        if "unticked" in g and not isinstance(g["unticked"], bool):
            raise ValueError("Invalid goal count")
        if "steps" in g and not is_number(g["steps"], 0, 1e6):
            raise ValueError("Invalid goal steps")
        if "counts" in g and not isinstance(g["counts"], bool):
            raise ValueError("Invalid goal counting")
        if "fund" in g and not isinstance(g["fund"], bool):
            raise ValueError("Invalid goal fund")
        for name in ("completes", "ticked"):
            if name in g and not (isinstance(g[name], list) and len(g[name]) <= 20 and
                                  all(isinstance(i, str) and len(i) <= 120 for i in g[name])):
                raise ValueError("Invalid linked goals")
        if "unit" in g and (not isinstance(g["unit"], str) or len(g["unit"]) > 20):
            raise ValueError("Invalid goal unit")
    for name in ("notes", "finances"):
        if not isinstance(state.get(name), dict) or not set(state[name]).issubset(MONTHS):
            raise ValueError("Invalid " + name)
    for note in state["notes"].values():
        if not isinstance(note, str) or len(note) > LONGEST_NOTE:
            raise ValueError("Invalid note")
    for entry in state["finances"].values():
        if not isinstance(entry, dict) or not set(entry).issubset(MONEY_FIELDS):
            raise ValueError("Invalid financial entry")
        for value in entry.values():
            if value is not None and (type(value) not in (int, float) or not -1e12 < value < 1e12):
                raise ValueError("Invalid financial amount")
    clean = {"version": 1, "goals": goals, "notes": state["notes"], "finances": state["finances"]}
    if "letters" in state:
        letters = state["letters"]
        if not isinstance(letters, dict) or any(
                not re.fullmatch(r"20[0-9]{2}", key) or not isinstance(entry, dict)
                or not set(entry) <= {"message", "reply", "sent"}
                or type(entry.get("sent", False)) is not bool
                or any(not isinstance(entry.get(k, ""), str) or len(entry.get(k, "")) > 10000
                       for k in ("message", "reply")) for key, entry in letters.items()):
            raise ValueError("Invalid letters")
        clean["letters"] = letters
    if "settings" in state:
        settings = state["settings"]
        if not isinstance(settings, dict) or not set(settings).issubset(TARGETS | STARTING | PROFILE):
            raise ValueError("Invalid settings")
        name, currency, welcome = settings.get("name"), settings.get("currency"), settings.get("welcome")
        if name is not None and (not isinstance(name, str) or len(name) > 40):
            raise ValueError("Invalid name")
        if currency is not None and not (isinstance(currency, str) and re.fullmatch(r"[A-Z]{3}", currency)):
            raise ValueError("Invalid currency")
        country = settings.get("country")
        if country is not None and not (isinstance(country, str) and re.fullmatch(r"[A-Z]{2}", country)):
            raise ValueError("Invalid country")
        if welcome is not None and not isinstance(welcome, bool):
            raise ValueError("Invalid welcome")
        if any(v is not None and not is_number(v, 0 if k in STARTING else 1, 1e12) for k, v in settings.items() if k not in PROFILE):
            raise ValueError("Invalid target amount")
        clean["settings"] = settings
    if year != years.FIRST:
        clean["year"] = year
    return validate_extras(state, clean, year)


def update_plan(state):
    """Returns a copy on the current plan. Anything you reworded or deleted is left alone."""
    state = json.loads(json.dumps(state))
    goals = state["goals"]
    by_id = {g["id"]: g for g in goals}
    for key, wording, changes in PLAN_EDITS:
        if key in by_id and by_id[key]["text"] == wording:
            by_id[key].update(changes)
    for g in goals:
        if g["scope"] == "habit" and g["text"] == "Read at least half a book.":
            g["text"] = "Make time to read."

    def add_after(anchor, goal):
        if goal["id"] not in by_id and len(goals) < 3000:
            goals.insert(goals.index(by_id[anchor]) + 1 if anchor in by_id else len(goals), goal)
            by_id[goal["id"]] = goal

    books = by_id.get("goal-015")
    if books and books["text"] == "Read six books.":
        add_after("goal-028", {"id": "goal-207", "scope": "quarter", "period": "3", "category": "Milestone",
                               "text": "Read one book.", "done": False, "target": 1, "unit": "books"})
        # Books already counted on the annual goal move into the quarters, earliest first.
        left = books.get("progress", 0)
        for key in ("goal-067", "goal-109", "goal-207", "goal-180"):
            part = by_id.get(key, {})
            target = part.get("target")
            if not target or part.get("unit") != "books":
                continue
            if part["done"]:
                left = max(0, left - target)
            elif left:
                part["progress"] = min(left, target)
                part["done"] = left >= target
                left -= part["progress"]
    projects = by_id.get("goal-011")
    if projects and projects["text"] == "Complete three meaningful technical projects.":
        add_after("goal-124", {"id": "goal-208", "scope": "month", "period": "07", "category": "Action",
                               "text": "Complete my second project: a personal one, to be decided.", "done": False})
    return validate(state)


def mend_text(value):
    """Half an emoji can be sent but never saved, so it becomes a replacement mark."""
    if isinstance(value, str):
        return value.encode("utf-16", "surrogatepass").decode("utf-16", "replace")
    if isinstance(value, list):
        return [mend_text(item) for item in value]
    if isinstance(value, dict):
        return {mend_text(key): mend_text(item) for key, item in value.items()}
    return value


def parse_json(raw):
    def reject(value):
        raise ValueError("Invalid number " + value)

    def finite(value):
        number = float(value)
        if not math.isfinite(number):
            reject(value)
        return number

    text = raw.decode("utf-8-sig") if isinstance(raw, bytes) else raw
    value = json.loads(text, parse_constant=reject, parse_float=finite)
    return mend_text(value) if "\\ud" in text.lower() else value


class NewerFormat(Exception):
    pass


def read_saved(path):
    raw = parse_json(path.read_bytes())
    plan = int(raw.get("plan", 1)) if isinstance(raw, dict) else 1
    if plan > PLAN or (isinstance(raw, dict) and type(raw.get("format")) is int and raw["format"] > FORMAT):
        raise NewerFormat()
    saves = raw.get("saves")
    saves = [s for s in saves if isinstance(s, str)][-SAVES_KEPT:] if isinstance(saves, list) else []
    return validate(raw["state"]), int(raw["revision"]), plan, saves


class Store:
    def __init__(self, path, year=years.FIRST, initial=None, photos=None):
        self.path = path
        self.year = year
        self.backups = path.parent / "backups"
        self.photos = photos or media.Photos(path.parent / "photos")
        self.previous = path.with_name("tracker.prev.json")
        self.lock = threading.Lock()
        self.guard = None
        self.plan = PLAN
        self.state, self.revision, self.saves = None, 0, []
        self.problem = None
        self.restorable = False
        self.sessions = set()
        self.notice = path.with_name("recovered.txt")
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.guard = open(path.parent / ".lock", "a+b")
        try:
            if fcntl:
                fcntl.flock(self.guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
            else:
                self.guard.seek(0)
                msvcrt.locking(self.guard.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            self.guard.close()
            raise SystemExit("Another Goalbook server is already using " + str(path.parent))
        try:
            self.open(initial)
        except NewerFormat:
            self.fail("This data was saved by a newer Goalbook, so it was left untouched. Open it with the newest copy of the app.")
        except OSError as error:
            self.fail("Your data could not be read or written (%s). It was left untouched. Check disk space and permissions, then reopen Goalbook." % (error.strerror or error))

    def fail(self, message, restorable=False):
        self.problem, self.restorable, self.state = message, restorable, None
        print("Cannot open %s: %s" % (self.path, message), file=sys.stderr, flush=True)

    def history(self):
        return list(self.backups.glob("*.json")) if self.backups.is_dir() else []

    def open(self, initial):
        if self.path.exists():
            try:
                self.state, self.revision, self.plan, self.saves = self.read_own(self.path)
            except UNREADABLE as error:
                self.recover(error)
        elif self.previous.exists() or self.history() or list(self.path.parent.glob("tracker.damaged-*")):
            self.recover("tracker.json is missing")
        else:
            if initial is None:
                # A brand-new Goalbook: an example plan, and the welcome screen to make it theirs.
                initial = parse_json((APP / "example.json").read_bytes())
                initial["settings"] = dict(initial.get("settings", {}), welcome=True)
            self.state = self.own(validate(initial))
            self.write(self.state, self.revision)
            self.private_copy(self.path, self.previous)
        if self.state is not None and self.plan < PLAN and self.year == years.FIRST:
            self.backups.mkdir(exist_ok=True, mode=0o700)
            self.private_copy(self.path, self.backups / datetime.datetime.now().strftime("upgrade-%Y%m%d-%H%M%S-%f.json"))
            state, revision = update_plan(self.state), self.revision + 1
            self.plan = PLAN
            self.write(state, revision)
            self.state, self.revision = state, revision

    def own(self, state):
        found = state.get("year", years.FIRST)
        if found != self.year:
            raise ValueError("That is the %d plan. Switch to %d to use it" % (found, found))
        return state

    def read_own(self, path):
        state, revision, plan, saves = read_saved(path)
        return self.own(state), revision, plan, saves

    def set_aside(self):
        if self.path.exists():
            stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
            self.private_copy(self.path, self.path.with_name("tracker.damaged-%s.json" % stamp))

    def recover(self, error):
        saved = sorted(self.history(), key=lambda p: p.stat().st_mtime, reverse=True)
        for candidate in [self.previous] + saved:
            try:
                state, revision, plan, saves = self.read_own(candidate)
            except (OSError, NewerFormat) + UNREADABLE:
                continue
            self.set_aside()  # a copy: the original stays until its replacement is safely written
            # Jump the revision so a tab left open cannot mistake this for the data it had.
            revision += 1000
            self.plan = plan
            self.write(state, revision, saves)
            self.state, self.revision, self.saves = state, revision, saves
            disk.write(self.notice, "The data file was damaged or missing, so the last good copy was restored. Please check your latest changes.".encode("utf-8"))
            print("Recovered from %s (%s)" % (candidate, error), file=sys.stderr, flush=True)
            return
        self.fail("The %d plan is damaged and has no readable snapshot. It was left untouched. You can restore it from an exported backup." % self.year, True)

    def private_copy(self, source, target):
        disk.write(target, source.read_bytes())

    def keep_history(self, replacing, extra=()):
        if not self.path.exists() or self.problem:
            return
        self.backups.mkdir(exist_ok=True, mode=0o700)
        now = datetime.datetime.now()
        daily = self.backups / now.strftime("daily-%Y-%m-%d.json")
        if not daily.exists():
            self.private_copy(self.path, daily)
        for kind in (("replace",) if replacing else ()) + tuple(extra):
            self.private_copy(self.path, self.backups / ("%s-%s.json" % (kind, now.strftime("%Y%m%d-%H%M%S-%f"))))
        self.private_copy(self.path, self.previous)
        for kind, keep in KEEP.items():
            for old in sorted(self.backups.glob(kind + "-*.json"))[:-keep]:
                old.unlink()

    def encode(self, state, revision, saves):
        record = {"format": FORMAT, "revision": revision, "plan": self.plan, "saves": saves, "state": state}
        return json.dumps(record, ensure_ascii=False, allow_nan=False, indent=1).encode("utf-8")

    def write(self, state, revision, saves=None):
        disk.write(self.path, self.encode(state, revision, self.saves if saves is None else saves))

    def commit(self, state, replacing=False, save=None, session=None):
        """Writes a new revision. The caller holds the lock."""
        revision = self.revision + 1
        saves = (self.saves + [save])[-SAVES_KEPT:] if save else self.saves
        payload = self.encode(state, revision, saves)  # before any history is spent on it
        extra = []
        if session and not self.problem:
            if session not in self.sessions:
                extra.append("session")
            elif removes_content(self.state, state):
                extra.append("phone")
        if self.problem:
            self.set_aside()
        self.keep_history(replacing, extra)
        dropped = media.photo_ids(self.state) - media.photo_ids(state)
        disk.write(self.path, payload)
        if dropped:
            self.photos.mark_removed(dropped)
        self.state, self.revision, self.saves = state, revision, saves
        self.problem, self.restorable = None, False
        if session:
            self.sessions.add(session)
        return revision

    def sync(self, body):
        """Keep the last shared plan beside the private library, never in exports or browser storage."""
        path = self.path.with_name("cloud-sync.json")
        with self.lock:
            previous = parse_json(path.read_bytes()) if path.exists() else {}
            if body.get("read") is True:
                return 200, previous
            if self.problem or body.get("generation") != previous.get("generation"):
                return 409, {"error": "Another tab updated sync. Reconnect in one tab."}
            if body.get("revision") != self.revision:
                return 409, {"error": "Desktop changed", "retry": True}
            uid, save = body.get("uid"), body.get("save")
            if not isinstance(uid, str) or not 1 <= len(uid) <= 128:
                raise ValueError("Invalid sync account")
            if save is not None and not (isinstance(save, str) and re.fullmatch(r"[a-zA-Z0-9-]{1,64}", save)):
                raise ValueError("Invalid sync save")
            base = body.get("base")
            if base is not None:
                base = self.own(validate(base))
            state = self.own(validate(body.get("state")))
            state.pop("photos", None)
            entry = {"uid": uid, "base": base, "generation": secrets.token_hex(16)}
            if save:
                entry.update(save=save, pending=dict(state))
            if "photos" in self.state:
                state["photos"] = self.state["photos"]
            if state != self.state:
                self.commit(state, replacing=previous.get("uid") != uid)
            disk.write(path, json.dumps(entry, ensure_ascii=False).encode("utf-8"))
            return 200, {"generation": entry["generation"], "revision": self.revision}

    def dismiss(self):
        with self.lock:
            if self.notice.exists():
                self.notice.unlink()

    def snapshot(self):
        recovered = self.notice.read_text(encoding="utf-8") if self.notice.exists() else None
        return {"revision": self.revision, "state": self.state, "recovered": recovered, "year": self.year, "saves": self.saves}

    def list_backups(self):
        if not self.backups.exists():
            return []
        found = [p for p in self.backups.iterdir() if BACKUP_NAME.fullmatch(p.name)]
        found.sort(key=lambda p: p.stat().st_mtime, reverse=True)
        return [{"name": p.name, "saved": p.stat().st_mtime} for p in found]


class Library:
    """One store for each year. 2027 stays where version 1 put it, later years get a folder each."""

    def __init__(self, data):
        self.data = data
        self.lock = threading.Lock()
        data.mkdir(parents=True, exist_ok=True, mode=0o700)
        first = Store(data / "tracker.json")
        self.photos = first.photos
        self.photos.clear_incoming()
        self.owner = self.read_owner()
        self.pin = pin.Lock(data / "pin.json")
        self.stores = {years.FIRST: first}
        folder = data / "years"
        for item in sorted(folder.iterdir()) if folder.is_dir() else []:
            if not re.fullmatch(r"20[0-9][0-9]", item.name) or not years.FIRST < int(item.name) <= years.LAST:
                continue
            # A folder without data is what an interrupted start leaves behind.
            if (item / "tracker.json").exists() or (item / "tracker.prev.json").exists() or list(item.glob("backups/*.json")) or list(item.glob("tracker.damaged-*")):
                self.stores[int(item.name)] = Store(item / "tracker.json", int(item.name), photos=self.photos)

    def read_owner(self):
        """Lets the launcher tell this account's Goalbook from anyone else's on the same port."""
        path = self.data / ".instance"
        try:
            found = path.read_text(encoding="ascii").strip()
            if re.fullmatch(r"[0-9a-f]{32}", found):
                return found
        except (OSError, ValueError):
            pass
        found = secrets.token_hex(16)
        try:
            disk.write(path, found.encode("ascii"))
        except OSError:
            pass  # a read-only disk: the data problem is reported on screen
        return found

    def states(self):
        found = {}
        for year, store in sorted(self.stores.items()):
            with store.lock:
                if store.state is None:
                    raise ValueError("%d can't be read right now, so fix or restore it first" % year)
                found[year] = store.state
        return found

    def carried(self, year):
        """What a year still takes live from the one before it."""
        before = self.stores.get(year - 1)
        if before is None or before.state is None:
            return None
        with before.lock:
            state = before.state

        def latest(field, starting):
            """The newest balance entered in any earlier year."""
            earlier, plan = year - 1, state
            while plan is not None:
                found = [entry[field] for _, entry in sorted(plan["finances"].items()) if entry.get(field) is not None]
                value = found[-1] if found else plan.get("settings", {}).get(starting)
                if value is not None:
                    return value
                earlier -= 1
                plan = self.stores[earlier].state if earlier in self.stores else None
            return None

        def invested(of):
            """Worked out as Core.books does: the last value entered, plus what was moved in since."""
            plan = self.stores[of].state if of in self.stores else None
            if plan is None:
                return None
            settings, finances = plan.get("settings", {}), plan["finances"]
            value = settings.get("investedStart")
            if value is None:
                value = invested(of - 1)
            checked = max([int(m) for m, entry in finances.items() if entry.get("cash") is not None] or [0])
            for number in range(1, 13):
                entry = finances.get("%02d" % number, {})
                moved = entry.get("added")
                if moved is None and number <= checked:
                    moved = settings.get("investMonthly")
                if entry.get("invested") is not None:
                    value = entry["invested"]
                elif moved:
                    value = max(0, round((value or 0) + moved, 2))
            return value

        december = state["finances"].get("12", {})
        missing = [] if december.get("cash") is not None or december.get("netWorth") is not None else ["money check-in"]
        if "12" not in self.photos.videos.listing(year - 1):
            missing.append("thankful video")
        if not state["notes"].get("12", "").strip():
            missing.append("reflection")
        lists = {}
        for _, kinds in sorted(state.get("accounts", {}).items()):
            lists.update({kind: items for kind, items in kinds.items() if items})
        return {"year": year - 1, "accounts": lists, "fund": latest("emergencyFund", "fundStart"), "invested": invested(year - 1),
                "debt": latest("debt", "debtStart"), "decemberMissing": missing,
                # Only December's cash can open a year. An older balance would blend last year's spending into January.
                "cash": december.get("cash")}

    def share_dates(self, year, before, after):
        """A date added to one year for the next shows up there too."""
        target = self.stores.get(year + 1)
        if target is None or target.state is None:
            return
        known = {e["id"] for e in (before or {}).get("events", [])}
        start = "%d-01-01" % (year + 1)
        added = [e for e in after.get("events", []) if e["id"] not in known and e["date"] >= start]
        if not added:
            return
        with target.lock:
            have = {e["id"] for e in target.state.get("events", [])}
            fresh = [e for e in added if e["id"] not in have]
            if fresh:
                state = json.loads(json.dumps(target.state))
                state.setdefault("events", []).extend(fresh)
                target.commit(validate(state))

    def restore(self, token):
        # Decode and validate media away from the live library. A bad last
        # clip must never replace a good first clip.
        with self.lock, tempfile.TemporaryDirectory(dir=self.data) as folder, ExitStack() as locks:
            root = pathlib.Path(folder)
            staged = media.Photos(root / "photos")
            states = self.photos.stage_restore(token, parse_json, validate, staged)
            for year in sorted(states):
                store = self.stores.get(year)
                if store:
                    locks.enter_context(store.lock)
                    if store.problem and not store.restorable:
                        raise ValueError(store.problem)
            videos = self.photos.videos
            locks.enter_context(videos.lock)
            updated = dict(self.stores)
            with ExitStack() as undo:
                for year, state in sorted(states.items()):
                    store = updated.get(year)
                    if store is None:
                        path = self.data / "years" / str(year) / "tracker.json"
                        if path.exists() or path.with_name("tracker.prev.json").exists():
                            raise ValueError("Reopen Goalbook before restoring this year")
                        undo.callback(path.unlink, missing_ok=True)
                        undo.callback(path.with_name("tracker.prev.json").unlink, missing_ok=True)
                        store = Store(path, year, state, self.photos)
                        undo.callback(store.guard.close)
                        if store.problem:
                            raise ValueError(store.problem)
                        updated[year] = store
                    else:
                        # commit replaces fields without mutating the previous plan.
                        undo.callback(vars(store).update, vars(store).copy())
                        for path in (store.path, store.previous):
                            if path.exists():
                                saved = root / (str(year) + path.name)
                                store.private_copy(path, saved)
                                undo.callback(os.replace, saved, path)
                            else:
                                undo.callback(path.unlink, missing_ok=True)
                        store.commit(state, replacing=True)

                # Photos are content-addressed. Never replace an intact copy.
                for photo in staged.folder.glob("*.jpg"):
                    if not self.photos.intact(photo.stem):
                        self.photos.folder.mkdir(mode=0o700, exist_ok=True)
                        target = self.photos.path(photo.stem)
                        if target.exists():
                            saved = root / photo.name
                            os.replace(target, saved)
                            undo.callback(os.replace, saved, target)
                        else:
                            undo.callback(target.unlink, missing_ok=True)
                        os.replace(photo, target)
                for clip in staged.videos.everything(states):
                    videos.folder.mkdir(mode=0o700, exist_ok=True)
                    current = videos.current(clip.stem)
                    if current and filecmp.cmp(current, clip, shallow=False):
                        continue
                    previous = videos.set_aside(clip.stem)
                    if previous:
                        undo.callback(videos.bring_back, clip.stem, previous)
                    else:
                        undo.callback((videos.folder / clip.name).unlink, missing_ok=True)
                    os.replace(clip, videos.folder / clip.name)
                self.stores = updated
                undo.pop_all()
            with suppress(OSError):
                (self.photos.incoming / token).unlink()
            return sorted(states)

    def purge(self, keep):
        if not isinstance(keep, list) or len(keep) > 50000 or not all(isinstance(key, str) for key in keep):
            raise ValueError("Invalid request")
        with self.lock:
            stores = [self.stores[year] for year in sorted(self.stores)]
            for store in stores:
                store.lock.acquire()
            try:
                if any(store.state is None for store in stores):
                    raise ValueError("A year can't be read right now, so nothing was deleted")
                removed = (self.photos.removed([store.state for store in stores], keep) + self.photos.videos.removed(media.REMOVED_GRACE) +
                           self.photos.unsaved.removed(media.REMOVED_GRACE))
                for item in removed:
                    item.unlink()
                return len(removed)
            finally:
                for store in stores:
                    store.lock.release()

    def current(self):
        # The newest year that has begun. A year started in December waits for January 1.
        begun = [year for year in self.stores if year <= today().year]
        return max(begun) if begun else years.FIRST

    def find(self, query):
        wanted = parse_qs(query).get("year", [None])[0]
        if wanted is None:
            return self.stores[self.current()]
        return self.stores.get(int(wanted)) if re.fullmatch(r"[0-9]{4}", wanted) else None

    def start(self, body):
        with self.lock:
            source = self.stores.get(body.get("year")) if type(body.get("year")) is int else None
            if source is None:
                return 404, {"error": "That year does not exist"}
            new = source.year + 1
            if new in self.stores:
                return 409, {"error": "%d has already been started" % new}
            if today() < years.opens_on(source.year):
                return 400, {"error": "%d opens on December 1, %d" % (new, source.year)}
            with source.lock:
                if source.state is None:
                    return 400, {"error": source.problem}
                if body.get("revision") != source.revision:
                    return 409, {"error": "your plan changed in another tab, so try again"}
                state = validate(years.next_year(source.state, body.get("habits"), body.get("goals")))
            folder = self.data / "years"
            folder.mkdir(exist_ok=True, mode=0o700)
            stores = dict(self.stores)
            stores[new] = Store(folder / str(new) / "tracker.json", new, state, self.photos)
            if stores[new].problem:
                if stores[new].guard:
                    stores[new].guard.close()
                return 500, {"error": "the new year could not be saved. Check disk space"}
            self.stores = stores
            return 200, {"year": new}


class Server(ThreadingHTTPServer):
    request_queue_size = 32  # Browsers fetch planner scripts and styles in parallel.
    daemon_threads = True

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # a closed tab is not an error
            super().handle_error(request, client_address)

    def server_bind(self):
        # HTTPServer does a reverse-DNS lookup here, which can stall start-up on macOS.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]


# path: (required content type, size limit)
OTHER_POSTS = {
    "/api/sync": ("application/json", MAX_BYTES),
    "/api/photo": ("image/jpeg", media.PHOTO_BYTES),
    "/api/unpack": ("application/zip", media.ARCHIVE_BYTES),
    "/api/restore": ("application/json", 2000),
    "/api/photos/purge": ("application/json", 2_000_000),
    "/api/video/remove": ("application/json", 2000),
    "/api/video/undo": ("application/json", 2000),
    "/api/pin/setup": ("application/json", 2000),
    "/api/pin/unlock": ("application/json", 2000),
    "/api/pin/touch": ("application/json", 2000),
    "/api/pin/leave": ("application/json", 2000),
    "/api/pin/lock": ("application/json", 2000),
    "/api/pin/settings": ("application/json", 2000),
    "/api/pin/recover": ("application/json", 2000),
    "/api/pin/recovery": ("application/json", 2000),
    "/api/notice/dismiss": ("application/json", 2000),
    "/api/year/start": ("application/json", 1_000_000),
    "/api/phone/start": ("application/json", 2000),
    "/api/phone/stop": ("application/json", 2000),
    "/api/phone/extend": ("application/json", 2000),
    "/api/phone/repair": ("application/json", 2000),
}


class Handler(BaseHTTPRequestHandler):
    timeout = 15
    device = "laptop"

    def log_message(self, *_):
        pass

    def send_payload(self, code, body, content="application/json; charset=utf-8", extra=(), cache="no-store"):
        self.send_response(code)
        self.send_header("Content-Type", content)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self'; script-src 'self'; frame-src https://shix13.github.io/goalbook/app/connect.html; connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        for name, value in extra:
            self.send_header(name, value)
        self.end_headers()
        # In pieces, because the socket timeout applies to each write as a whole.
        view = memoryview(body)
        for start in range(0, len(view), media.CHUNK):
            self.wfile.write(view[start:start + media.CHUNK])

    def send_backup(self, library, year):
        states = library.states()
        library.photos.incoming.mkdir(exist_ok=True, mode=0o700)
        library.photos.clear_incoming(3600)
        target = library.photos.incoming / ("export-" + secrets.token_hex(8))
        try:
            library.photos.pack(states, year, target)
            os.chmod(str(target), 0o600)
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(target.stat().st_size))
            # Not .zip: Safari unpacks those on download.
            self.send_header("Content-Disposition", 'attachment; filename="goalbook-backup-%s.goalbook"' % today().isoformat())
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.end_headers()
            with open(str(target), "rb") as source:
                for chunk in iter(lambda: source.read(media.CHUNK), b""):
                    self.wfile.write(chunk)
        finally:
            if target.exists():
                target.unlink()

    def discard_body(self):
        # Closing on an unread body resets the connection, and the reason would never arrive.
        try:
            left = min(int(self.headers.get("Content-Length", "0")), media.PHOTO_BYTES)
            while left > 0:
                chunk = self.rfile.read(min(left, 65536))
                if not chunk:
                    break
                left -= len(chunk)
        except (ValueError, OSError):
            pass

    def url(self):
        try:
            return urlsplit(self.path)
        except ValueError:
            self.json(400, {"error": "Invalid address"})
            return None

    def still_allowed(self):
        return True

    def pin_owner(self):
        """A session works only on the device it was opened on."""
        return "laptop"

    def session(self, closing=False):
        return self.server.library.pin.find(self.headers.get("X-Goal-Key"), self.pin_owner(), closing=closing)

    def may_get(self, url):
        if url.path in ASSETS or url.path in OPEN_GETS:
            return True
        lock, values = self.server.library.pin, parse_qs(url.query)
        if url.path == "/api/export":
            return lock.take_ticket(values.get("ticket", [""])[0], self.pin_owner())
        if url.path.startswith(("/photos/", "/videos/")):
            if lock.find(values.get("k", [""])[0], self.pin_owner(), media=True):
                return True
        return self.session() is not None

    def may_post(self, url):
        if url.path in OPEN_POSTS:
            return True
        # A recording that was still stopping when the lock came may land among the unsaved ones.
        late = url.path == "/api/video" and "draft" in parse_qs(url.query, True)
        return self.session(closing=late) is not None

    def need_pin(self):
        self.json(401, {"error": "Goalbook is locked", "locked": True})

    def pin_switch(self, action, body):
        if not isinstance(body, dict):
            raise ValueError("Invalid request")
        lock, owner = self.server.library.pin, self.pin_owner()
        if action == "setup":
            return lock.create(body.get("pin"), body.get("minutes", pin.DEFAULT_MINUTES), owner)
        if action == "unlock":
            return lock.unlock(body.get("pin"), owner)
        if action == "recover":
            if self.device != "laptop":
                raise pin.PinError("Use your recovery code on the laptop", 403)
            return lock.recover(body.get("code"), body.get("pin"), owner)
        session = self.session()
        if session is None:
            raise pin.PinError("Goalbook is locked", 401)
        if action == "settings":
            return lock.change(body.get("current"), body.get("new"), body.get("minutes"), session)
        if action == "recovery":
            if self.device != "laptop":
                raise pin.PinError("Make a recovery code on the laptop", 403)
            return lock.new_recovery(body.get("current"))
        if action == "leave":
            lock.leave(session, body.get("page"))
            return {}
        if action == "touch":
            lock.touch(session)
            # The time may have been changed in another tab.
            return {"minutes": lock.required()["minutes"]}
        elif body.get("everywhere") is True and self.device == "laptop":
            # Lock now means everything, including a door left open for a phone.
            lock.end_all()
            self.server.phone.stop(goodbye=True)
        else:
            lock.end(session)
        return {}

    def writer(self):
        return None

    def json(self, code, obj):
        self.send_payload(code, json.dumps(obj, ensure_ascii=False, allow_nan=False).encode("utf-8"))

    def permitted(self):
        port = self.server.server_port
        host = "127.0.0.1:%s" % port
        if self.headers.get("Host") != host:
            # Typing "localhost" is natural: redirect page loads, never serve data on that name.
            if self.command == "GET" and self.headers.get("Host") == "localhost:%s" % port and urlsplit(self.path).path in ("/", "/index.html"):
                self.send_payload(302, b"", "text/plain", [("Location", "http://%s/" % host)])
            else:
                self.json(403, {"error": "Only the local address is permitted"})
            return False
        origin = self.headers.get("Origin")
        if origin and origin != "http://" + host:
            self.json(403, {"error": "Cross-origin requests are not permitted"})
            return False
        return True

    def do_GET(self):
        if not self.permitted():
            return
        url = self.url()
        if url is None:
            return
        if not self.may_get(url):
            return self.need_pin()
        library = self.server.library
        if url.path == "/api/pin":
            session = self.session()
            if session:
                library.pin.arrive(session, parse_qs(url.query).get("page", [""])[0])
            return self.json(200, dict(library.pin.status(session), device=self.device))
        if url.path == "/api/health":
            return self.json(200, {"service": "goal-tracker-2027", "version": VERSION, "owner": library.owner})
        if url.path in ASSETS:
            path = APP / ASSETS[url.path]
            return self.send_payload(200, path.read_bytes(), TYPES[path.suffix])
        if url.path == "/api/phone" and self.device == "laptop":
            return self.json(200, self.server.phone.status())
        store = library.find(url.query)
        if store is None:
            return self.json(404, {"error": "That year does not exist"})
        try:
            return self.answer_get(url, library, store)
        except ValueError as error:
            return self.json(400, {"error": str(error)})
        except OSError as error:
            if isinstance(error, ConnectionError):
                raise
            return self.json(500, {"error": "That could not be read. Check disk space and permissions."})

    def answer_get(self, url, library, store):
        if store.problem and url.path in ("/api/state", "/api/revision"):
            return self.json(503, {"error": store.problem, "restorable": store.restorable,
                                   "year": store.year, "years": sorted(library.stores)})
        if url.path == "/api/state":
            with store.lock:
                snapshot = store.snapshot()
            snapshot["carried"] = library.carried(store.year)
            if self.device == "phone":
                snapshot["recovered"] = None
            snapshot["years"] = sorted(library.stores)
            snapshot["device"] = self.device
            snapshot["videos"] = library.photos.videos.listing(store.year)
            snapshot["videoDrafts"] = library.photos.unsaved.listing(store.year)
            snapshot["version"] = VERSION
            return self.json(200, snapshot)
        if url.path == "/api/revision":
            return self.json(200, {"version": VERSION, "revision": store.revision, "videos": library.photos.videos.listing(store.year),
                                   "videoDrafts": library.photos.unsaved.listing(store.year)})
        if url.path == "/api/backups":
            with store.lock:
                found = store.list_backups()
            return self.json(200, {"backups": found})
        if url.path == "/api/backup":
            name = parse_qs(url.query).get("name", [""])[0]
            if not BACKUP_NAME.fullmatch(name):
                return self.json(404, {"error": "Not found"})
            try:
                return self.json(200, {"state": read_saved(store.backups / name)[0]})
            except (OSError, NewerFormat) + UNREADABLE:
                return self.json(404, {"error": "That snapshot cannot be read"})
        if url.path == "/api/export":
            return self.send_backup(library, store.year)
        if url.path == "/api/export/check":
            states = library.states()
            session = self.session()
            if session is None:
                return self.need_pin()
            return self.json(200, {"years": sorted(states), "missing": library.photos.missing(states.values()),
                                   "ticket": library.pin.give_ticket(session)})
        if url.path == "/api/photos/removed":
            found = (library.photos.removed(library.states().values()) + library.photos.videos.removed(media.REMOVED_GRACE) +
                     library.photos.unsaved.removed(media.REMOVED_GRACE))
            return self.json(200, {"count": len(found), "bytes": sum(item.stat().st_size for item in found)})
        photo = re.fullmatch(r"/photos/([0-9a-f]{32})\.jpg", url.path)
        if photo:
            raw = store.photos.read(photo.group(1))
            if raw is None:
                return self.json(404, {"error": "Photo not found"})
            # Never cached: a copy in the browser would open without the PIN.
            return self.send_payload(200, raw, "image/jpeg")
        clip = re.fullmatch(r"/videos/(" + videos.KEY.pattern + ")", url.path)
        if clip:
            values = parse_qs(url.query, True)
            shelf = library.photos.unsaved if "draft" in values else library.photos.videos
            return self.send_video(shelf, clip.group(1), "download" in values)
        self.json(404, {"error": "Not found"})

    def send_video(self, shelf, key, download=False):
        with shelf.lock:
            path = shelf.current(key)
            source = open(str(path), "rb") if path else None  # stays readable if it gets replaced meanwhile
        if source is None:
            return self.json(404, {"error": "Video not found"})
        with source:
            size = os.fstat(source.fileno()).st_size
            start, end, code = 0, size - 1, 200
            # Safari plays nothing from a server that can't send part of a file.
            asked = re.fullmatch(r"bytes=([0-9]{0,18})-([0-9]{0,18})", self.headers.get("Range", ""))
            if asked and any(asked.groups()):
                first, last = asked.groups()
                if first:
                    start, end = int(first), min(int(last), end) if last else end
                else:
                    start = max(0, size - int(last))
                if start > end:
                    return self.send_payload(416, b"", "text/plain", [("Content-Range", "bytes */%d" % size)])
                code = 206
            self.send_response(code)
            self.send_header("Content-Type", videos.TYPES[path.suffix[1:]])
            self.send_header("Content-Length", str(end - start + 1))
            self.send_header("Accept-Ranges", "bytes")
            if code == 206:
                self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
            if download:
                self.send_header("Content-Disposition", 'attachment; filename="thankful-%s"' % path.name)
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.end_headers()
            source.seek(start)
            left = end - start + 1
            try:
                while left and self.still_allowed():
                    chunk = source.read(min(media.CHUNK, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
            except OSError:
                self.close_connection = True  # a paused or closed player; it asks again from where it was

    def video_key(self, year, month):
        store = self.server.library.stores.get(year) if type(year) is int else None
        if store is None or not isinstance(month, str) or not re.fullmatch(videos.SLOT, month):
            raise ValueError("Choose a month")
        if store.state is None:
            raise ValueError("This year can't be opened right now")
        return "%d-%s" % (year, month)

    def receive_video(self, query, replace=True):
        try:
            if self.headers.get_content_type() != "application/octet-stream":
                self.discard_body()
                return self.json(403, {"error": "Invalid request"})
            values = parse_qs(query)
            year = values.get("year", [""])[0]
            key = self.video_key(int(year) if re.fullmatch(r"[0-9]{4}", year) else None, values.get("month", [""])[0])
            if not replace and key[5:] not in MONTHS:
                raise ValueError("Choose a month")
            size = int(self.headers.get("Content-Length", "0"))
            photos = self.server.library.photos
            shelf = photos.unsaved if replace and "draft" in parse_qs(query, True) else photos.videos
            replaced = shelf.save(self.rfile, size, key, replace, self.still_allowed)
        except PermissionError as error:
            if not self.still_allowed():
                return self.json(401, {"error": "Phone access ended"})
            return self.json(500, {"error": "The video could not be saved (%s)" % (error.strerror or error)})
        except ValueError as error:
            self.discard_body_quickly()
            return self.json(400, {"error": str(error)})
        except OSError:
            return self.json(500, {"error": "The video could not be saved. Check the laptop's free space and try again."})
        if self.device == "phone" and not replace:
            self.server.phone.count_photo()
        return self.json(200, {"replaced": replaced})

    def discard_body_quickly(self):
        # Part of it may be read already, so never wait the full timeout for bytes that won't come.
        try:
            self.connection.settimeout(1)
            self.discard_body()
        except OSError:
            pass

    def change_video(self, action, body):
        if not isinstance(body, dict):
            raise ValueError("Invalid request")
        key = self.video_key(body.get("year"), body.get("month"))
        photos = self.server.library.photos
        shelf = photos.unsaved if body.get("draft") is True and action == "remove" else photos.videos
        if not self.still_allowed():
            return self.json(401, {"error": "Phone access ended"})
        if action == "remove":
            return self.json(200, {"removed": shelf.remove(key)})
        shelf.bring_back(key, body.get("undo"))
        return self.json(200, {})

    def read_body(self, limit):
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= limit:
            raise ValueError("That file is too large or empty")
        return self.rfile.read(size)

    def phone_switch(self, action, body):
        if not isinstance(body, dict):
            raise ValueError("Invalid request")
        access = self.server.phone
        if action == "start":
            access.start(body.get("scope"), body.get("address"))
        elif action == "stop":
            access.stop(goodbye=True)
        elif action == "extend":
            access.extend()
        else:
            access.repair()
        return access.status()

    def post_other(self, path):
        kind, limit = OTHER_POSTS[path]
        if self.headers.get_content_type() != kind:
            return self.json(403, {"error": "Invalid request"})
        library = self.server.library
        try:
            if path == "/api/unpack":
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= limit:
                    self.discard_body()
                    raise ValueError("That file is too large or empty")
                token = library.photos.receive(self.rfile, size)
                states, photos, missing, clips = library.photos.inspect(token, parse_json, validate)
                return self.json(200, {"token": token, "photos": photos, "missing": missing, **clips, "years": [
                    {"year": year, "goals": len(state["goals"]), "done": sum(g["done"] for g in state["goals"])}
                    for year, state in sorted(states.items())]})
            raw = self.read_body(limit)
            if path == "/api/year/start":
                body = parse_json(raw)
                if not isinstance(body, dict):
                    raise ValueError("Invalid request")
                return self.json(*library.start(body))
            if path.startswith("/api/pin/"):
                try:
                    answer = json.dumps(self.pin_switch(path.rsplit("/", 1)[1], parse_json(raw))).encode("utf-8")
                    # Before 2.7 photos could stay in the browser's cache, where they need no PIN.
                    extra = [("Clear-Site-Data", '"cache"')] if path == "/api/pin/setup" else ()
                    return self.send_payload(200, answer, extra=extra)
                except pin.PinError as error:
                    answer = {"error": str(error), "wait": error.wait}
                    if error.code == 401:
                        answer["locked"] = True
                    return self.json(error.code, answer)
            if path.startswith("/api/video/"):
                return self.change_video(path.rsplit("/", 1)[1], parse_json(raw))
            if path.startswith("/api/phone/"):
                return self.json(200, self.phone_switch(path.rsplit("/", 1)[1], parse_json(raw)))
            if path == "/api/photo":
                if not self.still_allowed():
                    return self.json(401, {"error": "Phone access ended"})
                return self.json(200, {"id": library.photos.add(raw)})
            body = parse_json(raw)
            if not isinstance(body, dict):
                raise ValueError("Invalid request")
            if path == "/api/sync":
                if self.device != "laptop" or body.get("year") != years.FIRST:
                    return self.json(403, {"error": "Sync is available on the 2027 desktop plan only"})
                return self.json(*library.stores[years.FIRST].sync(body))
            if path == "/api/restore":
                return self.json(200, {"years": library.restore(body.get("token"))})
            if path == "/api/photos/purge":
                return self.json(200, {"deleted": library.purge(body.get("keep", []))})
            store = library.stores.get(body.get("year")) if type(body.get("year")) is int else None
            if store is None:
                return self.json(404, {"error": "That year does not exist"})
            store.dismiss()
            return self.json(200, {})
        except RecursionError:
            return self.json(400, {"error": "Data is nested too deeply"})
        except ValueError as error:
            return self.json(400, {"error": str(error)})
        except UNREADABLE:
            return self.json(400, {"error": "That data is not valid"})
        except OSError:
            return self.json(500, {"error": "That could not be completed. Check free disk space and try again."})

    def do_POST(self):
        if not self.permitted():
            return
        url = self.url()
        if url is None:
            return
        path = url.path
        if path not in ("/api/state", "/api/video") and path not in OTHER_POSTS:
            self.discard_body()
            return self.json(404, {"error": "Not found"})
        if self.headers.get("X-Goal-Tracker") != "1":
            return self.json(403, {"error": "Invalid request"})
        if not self.may_post(url):
            self.discard_body_quickly()
            return self.need_pin()
        if path == "/api/video":
            return self.receive_video(url.query)
        if path in OTHER_POSTS:
            return self.post_other(path)
        if self.headers.get_content_type() != "application/json":
            return self.json(403, {"error": "Invalid request"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size <= 0 or size > MAX_BYTES:
                raise ValueError("Invalid request size")
            incoming = parse_json(self.rfile.read(size))
            if not isinstance(incoming, dict) or type(incoming.get("revision")) is not int:
                raise ValueError("Invalid request")
            store = self.server.library.find(urlsplit(self.path).query)
            if store is None:
                return self.json(404, {"error": "That year does not exist"})
            state = store.own(validate(incoming.get("state")))
            save = incoming.get("save")
            if save is not None and not (isinstance(save, str) and re.fullmatch(r"[A-Za-z0-9-]{1,64}", save)):
                raise ValueError("Invalid save")
            replacing = self.device == "laptop" and incoming.get("replace") is True
            before = None
            with store.lock:
                if not self.still_allowed():
                    result = 401, {"error": "Phone access ended"}
                elif store.problem and not (store.restorable and replacing):
                    result = 503, {"error": store.problem}
                elif not store.problem and incoming["revision"] != store.revision:
                    result = 409, {"error": "Data changed in another tab"}
                else:
                    before = store.state
                    result = 200, {"revision": store.commit(state, replacing, save, self.writer())}
            if result[0] == 200:
                try:
                    self.server.library.share_dates(store.year, before, state)
                except (OSError, ValueError) as error:
                    print("Could not copy dates to next year: %s" % error, file=sys.stderr, flush=True)
            return self.json(*result)
        except RecursionError:
            return self.json(400, {"error": "Data is nested too deeply"})
        except (ValueError, KeyError, TypeError, OverflowError) as error:
            return self.json(400, {"error": str(error)})
        except OSError:
            return self.json(500, {"error": "Saving failed. Check disk space and export a backup."})


class PhoneHandler(Handler):
    """What the network listener answers. Anything not named here does not exist for a phone."""

    timeout = 30
    device = "phone"

    def send_payload(self, code, body, content="application/json; charset=utf-8", extra=(), cache="no-store"):
        super().send_payload(code, body, content, extra, "no-store")  # leave no money or photos in the phone's cache

    def permitted(self):
        host = "%s:%s" % self.server.server_address[:2]
        if self.headers.get("Host") != host:
            self.json(403, {"error": "Unknown address"})
            return False
        origin = self.headers.get("Origin")
        if (origin and origin != "https://" + host) or (self.command == "POST" and self.headers.get("X-Goal-Tracker") != "1"):
            if self.command == "POST":
                self.discard_body()
            self.json(403, {"error": "Cross-origin requests are not permitted"})
            return False
        return True

    def scope(self):
        return self.server.phone.allowed(self.headers.get("Cookie"))

    def still_allowed(self):
        return self.scope() is not None

    def writer(self):
        return self.server.phone.session_tag()

    def pin_owner(self):
        tag = self.server.phone.session_tag()
        return "phone:%s" % tag if tag else "no phone"

    def locked(self):
        if self.command == "POST":
            self.discard_body()
        self.json(401, {"error": "Phone access ended"})

    def do_GET(self):
        if not self.permitted():
            return
        url = self.url()
        if url is None:
            return
        scope = self.scope()
        if scope:
            self.server.trust(self.client_address)
        if url.path == "/api/phone/session":
            answer = {"scope": scope}
            if scope:
                answer["left"] = self.server.phone.seconds_left()
                library = self.server.library
                year = library.current()
                month = today().month if today().year == year else 12 if today().year > year else 1
                answer.update(year=year, years=sorted(library.stores), month=month)
            return self.json(200, answer)
        if scope == "full" and (url.path in ASSETS or
                                url.path in ("/api/state", "/api/revision", "/api/pin") or
                                re.fullmatch(r"/photos/[0-9a-f]{32}\.jpg|/videos/" + videos.KEY.pattern, url.path)):
            return super().do_GET()
        if scope == "photos" and url.path == "/api/phone/video":
            # Asked before uploading, so a big file isn't sent only to be refused.
            values = parse_qs(url.query)
            key = "%s-%s" % (values.get("year", [""])[0], values.get("month", [""])[0])
            return self.json(200, {"exists": self.server.library.photos.videos.current(key) is not None})
        if url.path in PHONE_PAGE:
            path = APP / PHONE_PAGE[url.path]
            return self.send_payload(200, path.read_bytes(), TYPES[path.suffix])
        if scope is None and (url.path.startswith("/api/") or url.path.startswith(("/photos/", "/videos/"))):
            return self.locked()
        self.json(404, {"error": "Not found"})

    def do_POST(self):
        if not self.permitted():
            return
        url = self.url()
        if url is None:
            return
        try:
            if url.path == "/api/phone/pair":
                return self.pair()
            scope = self.scope()
            if scope is None:
                return self.locked()
            self.server.trust(self.client_address)
            if scope == "photos" and url.path == "/api/phone/photo":
                return self.add_photo(url.query)
            if scope == "photos" and url.path == "/api/phone/video":
                self.server.trust(self.client_address, phone.VIDEO_SECONDS)
                return self.receive_video(url.query, replace=False)
            if scope == "full" and url.path == "/api/video":
                self.server.trust(self.client_address, phone.VIDEO_SECONDS)
            if scope == "full" and url.path in ("/api/state", "/api/photo", "/api/video", "/api/video/remove", "/api/video/undo",
                                                       "/api/pin/unlock", "/api/pin/touch", "/api/pin/leave", "/api/pin/lock"):
                return super().do_POST()
            self.discard_body()
            self.json(404, {"error": "Not found"})
        except (ValueError, RecursionError) as error:
            self.json(400, {"error": str(error)})

    def pair(self):
        if self.headers.get_content_type() != "application/json":
            return self.json(403, {"error": "Invalid request"})
        body = parse_json(self.read_body(1000))
        if not isinstance(body, dict):
            raise ValueError("Invalid request")
        access = self.server.phone
        session = access.pair(body, self.headers.get("User-Agent", ""))
        if not session:
            return self.json(403, {"error": "That code didn't work. Check your laptop for the current one."})
        payload = json.dumps({"scope": access.scope}).encode("utf-8")
        cookie = "%s=%s; Path=/; Secure; HttpOnly; SameSite=Strict" % (phone.COOKIE, session)
        self.send_payload(200, payload, extra=[("Set-Cookie", cookie)])

    def add_photo(self, query):
        if self.headers.get_content_type() != "image/jpeg":
            return self.json(403, {"error": "Invalid request"})
        values = parse_qs(query)
        month, caption = values.get("month", [""])[0], values.get("caption", [""])[0]
        store = self.server.library.find(query)
        if store is None or month not in MONTHS or len(caption) > 200:
            raise ValueError("Choose a month")
        raw = self.read_body(media.PHOTO_BYTES)
        try:
            with store.lock:
                if self.scope() != "photos":  # checked last, because it may have ended during the upload
                    return self.json(401, {"error": "Phone access ended"})
                if store.problem:
                    return self.json(503, {"error": "This year can't be opened on the laptop right now."})
                state = json.loads(json.dumps(store.state))
                album = state.setdefault("photos", {}).setdefault(month, [])
                key = media.name_of(media.without_metadata(raw))
                added = all(item["id"] != key for item in album)
                if added and len(album) >= 100:
                    raise ValueError("That month already has 100 photos, the most it can hold.")
                store.photos.add(raw)
                if added:
                    album.append({"id": key, "caption": caption})
                    store.commit(validate(state))
        except OSError:
            return self.json(500, {"error": "The laptop couldn't save that photo. Check its free space."})
        if added:
            self.server.phone.count_photo()
        self.json(200, {"added": added})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=18727)
    parser.add_argument("--data", type=pathlib.Path, default=DEFAULT_DATA)
    args = parser.parse_args()
    try:
        server = Server(("127.0.0.1", args.port), Handler)
    except OSError as error:
        raise SystemExit("Cannot use port %d (%s). Is Goalbook already running?" % (args.port, error.strerror))
    server.library = Library(args.data)
    server.phone = phone.PhoneAccess(args.data / "phone", PhoneHandler, server.library)
    print("Goal Tracker: http://127.0.0.1:%d" % args.port, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.phone.stop()
        server.server_close()


if __name__ == "__main__":
    main()
