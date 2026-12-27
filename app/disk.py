"""Crash-safe file writes."""
import os
import secrets

try:
    import fcntl
except ImportError:
    fcntl = None


def flush(handle):
    handle.flush()
    if fcntl is not None and hasattr(fcntl, "F_FULLFSYNC"):
        try:
            # On macOS fsync alone leaves the data in the drive's cache.
            fcntl.fcntl(handle.fileno(), fcntl.F_FULLFSYNC)
            return
        except OSError:
            pass  # not every file system supports it
    os.fsync(handle.fileno())


def write(path, data):
    """The file is either the old one or the new one, never half of each."""
    temp = path.with_name("%s.%s.tmp" % (path.name, secrets.token_hex(4)))
    try:
        with open(os.open(str(temp), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as handle:
            handle.write(data)
            flush(handle)
        os.replace(str(temp), str(path))
    finally:
        if temp.exists():
            try:
                temp.unlink()
            except OSError:
                pass
