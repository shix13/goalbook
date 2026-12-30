"""Run only with Firebase Auth and Database emulators for demo-goalbook."""
import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def call(url, body=None, method=None):
    request = Request(url, json.dumps(body).encode() if body is not None else None,
                      {"Content-Type": "application/json"}, method=method)
    try:
        with urlopen(request, timeout=10) as response:
            return response.status, json.load(response)
    except HTTPError as error:
        return error.code, None


def account():
    status, user = call("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo",
                        {"returnSecureToken": True})
    assert status == 200
    return user["localId"], user["idToken"]


uid, token = account()
_, other = account()
path = f"http://127.0.0.1:9000/plans/{uid}.json?ns=demo-goalbook-default-rtdb"
owner = path + "&auth=" + token
plan = {"revision": 1, "payload": "{}"}
assert call(owner, plan, "PUT")[0] == 200
assert call(owner) == (200, plan)
assert call(owner, plan, "PUT")[0] in (401, 403)
for url in (path, path + "&auth=" + other):
    assert call(url)[0] in (401, 403)
    assert call(url, dict(plan, revision=2), "PUT")[0] in (401, 403)
assert call(owner, dict(plan, revision=2), "PUT")[0] == 200
print("Owner writes, stale updates, anonymous access and account isolation passed")
