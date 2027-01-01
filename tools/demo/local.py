"""Keeps both commands on this computer: they change an account's name and end talks, so a real site must never hear from them."""
import ipaddress
import urllib.parse
import urllib.request


def is_local(url):
    try:
        parts = urllib.parse.urlsplit(url)
        host = parts.hostname or ""
        return parts.scheme in ("http", "https") and (host == "localhost" or ipaddress.ip_address(host).is_loopback)
    except ValueError:
        return False


def not_local(url):
    return (f"{url} is not on this computer. This command changes an account's name, ends talks and makes up answers, so it "
            "only runs against a copy of the app you started yourself: http://localhost, http://127.0.0.1 or http://[::1].")


class NoRedirects(urllib.request.HTTPRedirectHandler):
    """An answer that points to another site is not followed there."""

    def redirect_request(self, *args, **kwargs):
        return None


def one_line(problem):
    """An error as one line that fits a log: an app's error page or Playwright's call log can be many."""
    text = " ".join(str(problem).split())
    return text if len(text) <= 400 else text[:400] + "..."
