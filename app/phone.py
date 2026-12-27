"""Phone access: an encrypted door on the local network that exists only while you have it switched on.

The normal server stays on 127.0.0.1. This opens a second listener on one private Wi-Fi address,
lets in one phone at a time with a single-use code, and closes itself when the time is up.
"""
import hashlib
import hmac
import ipaddress
import os
import re
import secrets
import shutil
import socket
import ssl
import subprocess
import threading
import time
from http.server import ThreadingHTTPServer
from socketserver import TCPServer

PORT = 18729
SCOPES = ("photos", "full")
MINUTES = 30
LONGEST = 4 * 3600
CODE_TRIES = 8
CONNECTIONS = 96
PER_DEVICE = 24
STRANGER_SECONDS = 30  # whole request, until the cookie is checked
MEMBER_SECONDS = 300
VIDEO_SECONDS = 1500  # a long video over slow Wi-Fi
GOODBYE_SECONDS = 12  # after Turn off: long enough to tell the phone it is over, with no access
COOKIE = "__Host-goalbook-phone"
CERT_DAYS = 397
HOME_NETS = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]
# Tunnels and virtual machines: a phone on the Wi-Fi cannot reach these.
SKIP = ("lo", "utun", "tun", "tap", "ppp", "ipsec", "wg", "docker", "br-", "virbr", "vmnet", "vboxnet", "awdl", "llw", "gif", "stf")
CERT_CONFIG = """[req]
distinguished_name = name
x509_extensions = extra
prompt = no
[name]
CN = Goalbook on this laptop
[extra]
subjectAltName = IP:%s
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
"""


class PhoneError(ValueError):
    """A message that is safe and useful to show to the user."""


def tool(name, *paths):
    for path in paths:
        if os.access(path, os.X_OK):
            return path
    return shutil.which(name)


def parse_interfaces(text):
    """Reads either macOS `ifconfig` or Linux `ip -4 -o addr`."""
    found, name = [], ""
    for line in text.splitlines():
        head = re.match(r"^([A-Za-z0-9_.-]+): ", line) or re.match(r"^\d+: +([A-Za-z0-9_.@-]+) ", line)
        if head:
            name = head.group(1)
        match = re.search(r"\binet (\d+\.\d+\.\d+\.\d+)", line)
        if not match or name.startswith(SKIP):
            continue
        try:
            address = ipaddress.ip_address(match.group(1))
        except ValueError:
            continue
        if any(address in net for net in HOME_NETS):
            found.append((name, str(address)))
    found.sort(key=lambda item: not item[0].startswith(("en", "wl", "wifi")))  # Wi-Fi and Ethernet first
    return list(dict.fromkeys(address for _, address in found))


def addresses():
    command = tool("ifconfig", "/sbin/ifconfig")
    args = [command] if command else []
    if not os.path.exists("/System/Library") and tool("ip", "/usr/sbin/ip", "/usr/bin/ip"):
        args = [tool("ip", "/usr/sbin/ip", "/usr/bin/ip"), "-4", "-o", "addr"]
    if not args:
        return []
    try:
        done = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5)
    except (OSError, subprocess.TimeoutExpired):
        return []
    return parse_interfaces(done.stdout.decode("utf-8", "replace"))


def certificate(folder, address):
    """One certificate per laptop address, reused so the phone only has to accept it once."""
    home = folder / address
    cert, key, config = home / "cert.pem", home / "key.pem", home / "openssl.cnf"
    if cert.exists() and key.exists() and time.time() - cert.stat().st_mtime < (CERT_DAYS - 30) * 86400:
        return cert, key
    openssl = tool("openssl", "/usr/bin/openssl")
    if not openssl:
        raise PhoneError("OpenSSL is needed to encrypt the connection, and it was not found.")
    folder.mkdir(exist_ok=True, mode=0o700)
    home.mkdir(exist_ok=True, mode=0o700)
    config.write_text(CERT_CONFIG % address, encoding="ascii")
    # Created empty and private first, so the key is never readable by others.
    os.close(os.open(str(key), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600))
    try:
        done = subprocess.run([openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", str(CERT_DAYS),
                               "-config", str(config), "-keyout", str(key), "-out", str(cert)],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
        failed = done.returncode != 0
    except (OSError, subprocess.TimeoutExpired):
        failed = True
    if failed:
        for path in (cert, key):
            if path.exists():
                path.unlink()
        raise PhoneError("The encryption certificate could not be created.")
    os.chmod(key, 0o600)
    return cert, key


def tls_context(cert, key):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    try:
        context.minimum_version = ssl.TLSVersion.TLSv1_2
    except (AttributeError, ValueError):  # older LibreSSL builds of Python
        context.options |= ssl.OP_NO_TLSv1 | ssl.OP_NO_TLSv1_1
    context.load_cert_chain(str(cert), str(key))
    return context


class Listener(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, handler, context):
        self.context = context
        self.guard = threading.Lock()
        self.open = {}  # connection: [raw handle, client IP, time it must end by]
        super().__init__(address, handler)

    def server_bind(self):
        TCPServer.server_bind(self)  # skips a reverse-DNS lookup
        self.server_name, self.server_port = self.server_address[:2]

    def process_request(self, request, client_address):
        peer = client_address[0]
        with self.guard:
            full = len(self.open) >= CONNECTIONS or sum(1 for entry in self.open.values() if entry[1] == peer) >= PER_DEVICE
            if not full:
                # A second handle on the same connection, so it can be cut from another thread.
                key = client_address
                self.open[key] = [request.dup(), peer, time.time() + STRANGER_SECONDS]
        if full:
            return self.shutdown_request(request)
        try:
            super().process_request(request, client_address)
        except Exception:
            self.forget(key)
            raise

    def forget(self, key):
        with self.guard:
            entry = self.open.pop(key, None)
        if entry:
            entry[0].close()

    def trust(self, client_address, seconds=MEMBER_SECONDS):
        """A paired phone gets time for an upload."""
        with self.guard:
            entry = self.open.get(client_address)
            if entry:
                entry[2] = time.time() + seconds

    def cut(self, expired_only=False):
        now = time.time()
        with self.guard:
            for handle, _, until in self.open.values():
                if expired_only and until > now:
                    continue
                try:
                    handle.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass  # already closed

    def finish_request(self, request, client_address):
        # The handshake runs here, in the connection's own thread, so a stalled one blocks nobody.
        try:
            request.settimeout(10)
            with self.context.wrap_socket(request, server_side=True) as secure:
                try:
                    self.RequestHandlerClass(secure, client_address, self)
                finally:
                    self.forget(client_address)  # before closing, so the port can't be reused under the same key
        finally:
            self.forget(client_address)

    def handle_error(self, request, client_address):
        pass  # Refused certificates, port scans and closed tabs are all normal here.


def same(given, expected):
    return isinstance(given, str) and bool(expected) and hmac.compare_digest(given.encode("utf-8", "replace"), expected.encode("utf-8"))


def device_name(agent):
    for word, name in (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android phone"), ("Macintosh", "Mac"), ("Windows", "Windows PC")):
        if word in agent:
            return name
    return "Unknown device"


class PhoneAccess:
    def __init__(self, folder, handler, library):
        self.folder = folder
        self.handler = handler
        self.library = library
        self.lock = threading.RLock()
        self.listener = self.leaving = None
        self.ended = None
        self.clear()

    def clear(self):
        self.scope = self.address = self.token = self.code = self.session = self.device = None
        self.deadline = 0
        self.tries = self.received = 0

    def live(self):
        return self.listener is not None and time.time() < self.deadline

    def arm(self):
        """A fresh QR secret and typed code. Whoever was connected is disconnected."""
        self.token = secrets.token_urlsafe(24)
        self.code = "%06d" % secrets.randbelow(10 ** 6)
        self.tries = 0
        self.session = self.device = None
        if isinstance(self.listener, Listener):
            self.listener.cut()

    def start(self, scope, address):
        if scope not in SCOPES:
            raise PhoneError("Choose what the phone may do.")
        with self.lock:
            self.stop()
            self.ended = None
            available = addresses()
            if not available:
                raise PhoneError("This laptop is not on Wi-Fi. Join your Wi-Fi or your phone's hotspot, then try again.")
            if address is not None and address not in available:
                raise PhoneError("The network changed. Close this and open Phone access again.")
            address = address or available[0]
            try:
                context = tls_context(*certificate(self.folder, address))
            except ssl.SSLError:
                raise PhoneError("The saved certificate is damaged. Delete the data/phone folder and try again.")
            for port in (PORT, 0):  # a steady port keeps the phone's saved certificate approval
                try:
                    listener = Listener((address, port), self.handler, context)
                    break
                except OSError:
                    listener = None
            if listener is None:
                raise PhoneError("That network address could not be opened.")
            listener.phone = self
            listener.library = self.library
            self.listener, self.scope, self.address = listener, scope, address
            self.deadline = time.time() + MINUTES * 60
            self.arm()
            threading.Thread(target=listener.serve_forever, daemon=True).start()
            threading.Thread(target=self.watch, args=(listener,), daemon=True).start()

    def watch(self, listener):
        ticks = 0
        while True:
            time.sleep(2)
            ticks += 1
            listener.cut(expired_only=True)
            # Outside the lock: asking the system for addresses takes a moment.
            moved = ticks % 3 == 0 and self.address is not None and self.address not in addresses()
            with self.lock:
                if self.listener is not listener:
                    return
                if time.time() >= self.deadline:  # wall clock, so time asleep counts
                    self.stop()
                    self.ended = "time"
                    return
                if moved:
                    self.stop()
                    self.ended = "network"
                    return

    def stop(self, goodbye=False):
        """Access ends immediately. With `goodbye` the closed door keeps saying so briefly, so the phone clears."""
        with self.lock:
            listener, self.listener = self.listener, None
            leaving, self.leaving = self.leaving, None
            had_phone = self.session is not None
            self.clear()
            if listener and goodbye and had_phone:
                self.leaving = listener
                timer = threading.Timer(GOODBYE_SECONDS, self.close_leaving, [listener])
                timer.daemon = True
                timer.start()
        if leaving:
            self.close(leaving)
        if listener:
            if goodbye and had_phone:
                listener.cut()
            else:
                self.close(listener)

    def close_leaving(self, listener):
        with self.lock:
            if self.leaving is not listener:
                return
            self.leaving = None
            self.close(listener)  # inside the lock, so a restart waits for the port to be free

    def close(self, listener):
        listener.cut()
        listener.shutdown()
        listener.server_close()
        listener.cut()

    def extend(self):
        with self.lock:
            if not self.live():
                raise PhoneError("Phone access is off.")
            self.deadline = min(time.time() + LONGEST, self.deadline + MINUTES * 60)

    def repair(self):
        with self.lock:
            if not self.live():
                raise PhoneError("Phone access is off.")
            self.arm()

    def pair(self, body, agent):
        """Returns the session cookie value, or None."""
        with self.lock:
            if not self.live() or self.session:
                return None
            allowed = same(body.get("token"), self.token)
            if not allowed and "code" in body and self.code:
                allowed = same(body["code"], self.code)
                if not allowed:
                    self.tries += 1
                    if self.tries >= CODE_TRIES:
                        self.code = None  # guessing is over; the QR code still works
            if not allowed:
                return None
            self.session = secrets.token_urlsafe(32)
            self.device = device_name(agent)
            self.token = self.code = None
            return self.session

    def allowed(self, cookie_header):
        with self.lock:
            if not self.live() or not self.session:
                return None
            for part in (cookie_header or "").split(";"):
                name, _, value = part.strip().partition("=")
                if name == COOKIE and same(value, self.session):
                    return self.scope
            return None

    def seconds_left(self):
        return max(0, int(self.deadline - time.time()))

    def session_tag(self):
        with self.lock:
            return hashlib.sha256(self.session.encode("utf-8")).hexdigest() if self.session else None

    def count_photo(self):
        with self.lock:
            self.received += 1

    def status(self):
        with self.lock:
            if not self.live():
                return {"on": False, "addresses": addresses(), "ended": self.ended}
            base = "https://%s:%d/" % (self.address, self.listener.server_port)
            return {"on": True, "scope": self.scope, "url": base, "code": self.code,
                    "link": base + "#pair=" + self.token if self.token else None,
                    "left": max(0, int(self.deadline - time.time())),
                    "extendable": self.deadline - time.time() < LONGEST - 60,
                    "device": self.device, "received": self.received}
