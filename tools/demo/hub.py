"""One guest's phone without a browser: a cookie of its own, a live connection to /hubs/deck, and the guest pages' calls.

The live connection is SignalR over long polling: plain requests, with JSON messages that each end in 0x1E.
"""
import http.client
import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from local import NoRedirects

END = "\x1e"
INVOCATION, COMPLETION, CLOSE = 1, 3, 7
# The app answers a poll with nothing after 90 seconds, so a read may take longer than that.
POLL_TIMEOUT = 120
CALL_TIMEOUT = 30


class Refused(Exception):
    """The app said no. status is the HTTP status (0 for the live connection) and error the app's own word for it."""

    def __init__(self, asked, status, error, body=None):
        super().__init__(f"{asked}: {status or 'hub'} {error}")
        self.status = status
        self.error = error
        self.body = body or {}


class Lost(Exception):
    """The app can't be reached, or it has dropped this connection."""


_app = urllib.request.build_opener(NoRedirects())


def split_messages(text):
    return [_read_json(part) for part in text.split(END) if part]


def _read_json(text):
    try:
        return json.loads(text)
    except ValueError as error:
        # Something in front of the app answered, or the answer was cut off.
        raise Lost(f"the answer isn't JSON: {text[:200]!r}") from error


class Guest:
    def __init__(self, url, code, number, cookie):
        self.number = number
        self.joined = False
        self._url = url.rstrip("/")
        self._code = code
        self._cookie = "sw_guest=" + cookie
        self._connection = None

    def join(self, hear):
        """Connects and joins the talk. Returns the room's state once the app has confirmed the join.

        hear is then called with every audience event, on a thread of this guest's own.
        """
        about = self._send("POST", "/hubs/deck/negotiate?negotiateVersion=1", b"")
        connection = "/hubs/deck?id=" + urllib.parse.quote(_read_json(about)["connectionToken"], safe="")
        # The first poll only opens the connection.
        self._send("GET", connection)
        self._send("POST", connection, (json.dumps({"protocol": "json", "version": 1}) + END).encode())
        call = {"type": INVOCATION, "invocationId": "1", "target": "JoinAudience", "arguments": [self._code]}
        self._send("POST", connection, (json.dumps(call) + END).encode())
        state, early = self._confirmed(connection)
        self._connection = connection
        self.joined = True
        threading.Thread(target=self._listen, args=(connection, early, hear), daemon=True).start()
        return state

    def leave(self):
        """Hangs up, as closing the page does."""
        connection, self._connection, self.joined = self._connection, None, False
        if connection:
            self._send("DELETE", connection)

    def call(self, method, path, body=None):
        """One call to this talk's guest routes, such as "/poll"."""
        if not self.joined:
            # The app counts this as a wrong code, and ten of those a minute lock out everyone on this address.
            raise Lost(f"guest {self.number} hasn't joined")
        data = None if body is None else json.dumps(body).encode()
        return _read_json(self._send(method, f"/api/join/{self._code}{path}", data))

    def _confirmed(self, connection):
        early = []
        give_up = time.monotonic() + CALL_TIMEOUT
        while time.monotonic() < give_up:
            for message in split_messages(self._send("GET", connection)):
                if message.get("type") == COMPLETION:
                    if "error" in message:
                        # "An unexpected error occurred ... HubException: no_session"
                        raise Refused("JoinAudience", 0, message["error"].rsplit(" ", 1)[-1])
                    return message["result"], early
                if message.get("type") is None and "error" in message:
                    raise Refused("handshake", 0, message["error"])
                early.append(message)
        raise Lost("the app never confirmed the join")

    def _listen(self, connection, messages, hear):
        try:
            while connection == self._connection:
                for message in messages:
                    if message.get("type") == INVOCATION and message["target"] == "audienceEvent":
                        hear(message["arguments"][0])
                    elif message.get("type") == CLOSE:
                        raise Lost("the app closed the connection")
                messages = split_messages(self._send("GET", connection, timeout=POLL_TIMEOUT))
        except (Lost, Refused):
            pass
        finally:
            # Dropped, or hung up by leave(). A dropped guest joins again when the room next looks.
            if connection == self._connection:
                self.joined = False

    def _send(self, method, path, data=None, timeout=CALL_TIMEOUT):
        headers = {"Cookie": self._cookie}
        if data is not None:
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(self._url + path, data=data, headers=headers, method=method)
        try:
            with _app.open(request, timeout=timeout) as response:
                if response.status == 204:
                    raise Lost("the app closed the connection")
                return response.read().decode()
        except urllib.error.HTTPError as error:
            text = error.read().decode()
            try:
                body = json.loads(text)
            except ValueError:
                body = {}
            raise Refused(f"{method} {path.partition('?')[0]}", error.code, body.get("error", text[:200]), body) from error
        except (urllib.error.URLError, http.client.HTTPException, OSError) as error:
            raise Lost(f"{method} {path.partition('?')[0]}: {error}") from error
