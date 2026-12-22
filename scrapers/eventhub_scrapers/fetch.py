"""Polite HTTP: robots.txt check, per-domain throttle, small retry."""
import time
import urllib.robotparser
from urllib.parse import urlsplit

import httpx

USER_AGENT = "Mozilla/5.0 (compatible; EventHubBot/0.1; +https://eventhub.garvitdubey.me)"
DELAY_S = 3.0


class Fetcher:
    def __init__(self) -> None:
        self.client = httpx.Client(headers={"User-Agent": USER_AGENT, "Accept-Language": "en-IN,en;q=0.9"},
                                   follow_redirects=True, timeout=30)
        self._robots: dict[str, urllib.robotparser.RobotFileParser] = {}
        self._last: dict[str, float] = {}

    def allowed(self, url: str) -> bool:
        host = urlsplit(url).netloc
        rp = self._robots.get(host)
        if rp is None:
            rp = urllib.robotparser.RobotFileParser()
            try:
                r = self.client.get(f"https://{host}/robots.txt")
                rp.parse(r.text.splitlines() if r.status_code == 200 else [])
            except httpx.HTTPError:
                rp.parse([])
            self._robots[host] = rp
        return rp.can_fetch(USER_AGENT, url)

    def get(self, url: str) -> str | None:
        if not self.allowed(url):
            print(f"  robots.txt disallows {url}")
            return None
        host = urlsplit(url).netloc
        wait = self._last.get(host, 0) + DELAY_S - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        for attempt in range(2):
            try:
                r = self.client.get(url)
                self._last[host] = time.monotonic()
                if r.status_code == 200:
                    return r.text
                print(f"  HTTP {r.status_code} for {url}")
                if r.status_code < 500 and r.status_code != 429:
                    return None
            except httpx.HTTPError as e:
                print(f"  {type(e).__name__} for {url}")
            time.sleep(10 * (attempt + 1))
        return None
