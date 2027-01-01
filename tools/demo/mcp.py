"""Talks to a SlideWorks app as one signed-in person and as their agent: /api with the session cookie, /mcp with a token.

Signing in and connecting the agent do what AgentOAuthClient.cs does in the acceptance tests, with consent sent over HTTP.
"""
import base64
import hashlib
import http.client
import http.cookiejar
import json
import re
import secrets
import urllib.error
import urllib.parse
import urllib.request

from local import NoRedirects, is_local, not_local

# Nothing listens here: the code is read from the address the app answers with.
CALLBACK = "http://127.0.0.1:33418/callback"
SCOPE = "decks"


class Refused(Exception):
    """The app said no, or gave no usable answer. The message holds what was asked and the app's own words."""


class Agent:
    def __init__(self, url, name):
        self.url = url.rstrip("/")
        self._name = name
        self._token = None
        # The person's browser has the session cookie. Their agent has none: the app refuses a cookie without an Origin.
        self._browser = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()), NoRedirects())
        self._agent = urllib.request.build_opener(NoRedirects())

    def sign_in(self, email, password):
        self.api("POST", "/api/signin/password", {"email": email, "password": password, "returnTo": "/"})

    def connect(self):
        """Registers an agent, allows it as the signed-in person and keeps its token."""
        status, headers, _ = self._send("POST", self.url + "/mcp", b"{}", _MCP_HEADERS)
        found = re.search('resource_metadata="([^"]+)"', headers.get("WWW-Authenticate", ""))
        if status != 401 or not found:
            raise Refused(f"/mcp: expected a 401 that names its sign-in, got {status}")
        resource = self._json("GET", found.group(1))
        server = self._json("GET", resource["authorization_servers"][0] + "/.well-known/oauth-authorization-server")
        client = self._json("POST", server["registration_endpoint"], {
            "client_name": self._name,
            "redirect_uris": [CALLBACK],
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
        })["client_id"]

        verifier = secrets.token_urlsafe(48)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        state = secrets.token_urlsafe(16)
        authorize = server["authorization_endpoint"] + "?" + urllib.parse.urlencode({
            "response_type": "code",
            "client_id": client,
            "redirect_uri": CALLBACK,
            "state": state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "scope": SCOPE,
            "resource": resource["resource"],
        })
        status, headers, body = self._send("GET", authorize, sender=self._browser)
        request = _query(headers.get("Location", "")).get("request")
        if not request:
            raise Refused(f"authorize: {status} {headers.get('Location') or body}")
        allowed = self.api("POST", "/api/oauth/consent/" + urllib.parse.quote(request), {"approve": True})
        answer = _query(allowed["redirect"])
        if answer.get("state") != state or "code" not in answer:
            raise Refused(f"consent: no code in {allowed['redirect']}")

        form = urllib.parse.urlencode({
            "grant_type": "authorization_code",
            "client_id": client,
            "code": answer["code"],
            "redirect_uri": CALLBACK,
            "code_verifier": verifier,
            "resource": resource["resource"],
        }).encode()
        status, _, body = self._send(
            "POST", server["token_endpoint"], form, {"Content-Type": "application/x-www-form-urlencoded"})
        if status != 200:
            raise Refused(f"token: {status} {body}")
        self._token = _read_json("token", body)["access_token"]

    def api(self, method, path, body=None):
        """One call to the app's own API. A write carries the app's Origin, as its own pages do."""
        return self._json(method, self.url + path, body, {"Origin": self.url}, self._browser)

    def tool(self, name, arguments):
        """One MCP tool call. /mcp keeps no session, so there is no handshake."""
        call = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": arguments}}
        status, _, text = self._send("POST", self.url + "/mcp", json.dumps(call).encode(),
                                     {**_MCP_HEADERS, "Authorization": "Bearer " + self._token})
        if status != 200:
            raise Refused(f"{name}: {status} {text}")
        return read_answer(name, text)

    def upload(self, url, content, content_type):
        status, _, body = self._send("PUT", url, content, {"Content-Type": content_type})
        if status >= 300:
            raise Refused(f"upload: {status} {body}")

    def _json(self, method, url, body=None, headers=None, sender=None):
        data = None if body is None else json.dumps(body).encode()
        headers = {"Content-Type": "application/json", **(headers or {})}
        status, _, text = self._send(method, url, data, headers, sender)
        if status >= 300:
            raise Refused(f"{method} {urllib.parse.urlsplit(url).path}: {status} {text}")
        return _read_json(f"{method} {urllib.parse.urlsplit(url).path}", text) if text else None

    def _send(self, method, url, data=None, headers=None, sender=None):
        # Checked on every call: the app's own answers name the addresses to sign in and upload at.
        if not is_local(url):
            raise Refused(not_local(url))
        request = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
        try:
            try:
                answer = (sender or self._agent).open(request, timeout=60)
            except urllib.error.HTTPError as error:
                answer = error
            with answer:
                return answer.status, answer.headers, answer.read().decode(errors="replace")
        except (OSError, http.client.HTTPException) as error:
            raise Refused(f"{method} {url}: {getattr(error, 'reason', None) or error or type(error).__name__}") from error


def read_answer(name, text):
    """What a tools/call response says: its last data line when it is an event stream."""
    lines = [line[len("data:"):] for line in text.splitlines() if line.startswith("data:")]
    message = _read_json(name, lines[-1] if lines else text)
    if "error" in message:
        raise Refused(f"{name}: {message['error']['message']}")
    result = message["result"]
    said = "".join(block.get("text", "") for block in result.get("content", []))
    if result.get("isError"):
        raise Refused(f"{name}: {said}")
    return result.get("structuredContent") or _read_json(name, said)


def _read_json(asked, text):
    try:
        return json.loads(text)
    except ValueError as error:
        raise Refused(f"{asked}: the answer isn't JSON: {text[:200]!r}") from error


_MCP_HEADERS = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}


def _query(url):
    return dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
