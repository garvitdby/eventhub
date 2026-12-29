"""Turn a schema.org Event dict into an `events` table row."""
import hashlib
import html
import re
from datetime import date, datetime, time, timedelta, timezone
from urllib.parse import urlsplit, urlunsplit

from .categorize import categorize
from .sources import Page

IST = timezone(timedelta(hours=5, minutes=30))
CITY_ALIASES = {
    "bengaluru": ["bengaluru", "bangalore"],
    "delhi-ncr": ["delhi", "new delhi", "gurgaon", "gurugram", "noida", "greater noida",
                  "ghaziabad", "faridabad"],
    "mumbai": ["mumbai", "bombay", "thane"],
    "hyderabad": ["hyderabad", "secunderabad"],
}
LOCALITY_CANON = {"bangalore": "Bengaluru", "bombay": "Mumbai", "gurgaon": "Gurugram", "new delhi": "Delhi"}


def _first(x):
    return x[0] if isinstance(x, list) and x else x


def _text(x) -> str | None:
    if x is None:
        return None
    s = html.unescape(str(x))
    s = re.sub(r"<[^>]+>", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s or None


def canonical_url(url: str) -> str:
    p = urlsplit(url.strip())
    return urlunsplit((p.scheme or "https", p.netloc.lower(), p.path.rstrip("/"), "", ""))


def parse_start(value: str) -> tuple[int, bool] | None:
    """Return (unix seconds, has_time). Date-only values are taken as midnight IST."""
    if not value:
        return None
    v = str(value).strip().replace("Z", "+00:00")
    try:
        if len(v) == 10:
            d = date.fromisoformat(v)
            return int(datetime.combine(d, time(0), IST).timestamp()), False
        dt = datetime.fromisoformat(v)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=IST)
    return int(dt.timestamp()), True


def _price(offers) -> tuple[int | None, bool]:
    prices: list[float] = []
    free = False
    for o in offers if isinstance(offers, list) else [offers]:
        if not isinstance(o, dict):
            continue
        cur = (o.get("priceCurrency") or "INR").upper()
        for key in ("price", "lowPrice"):
            raw = o.get(key)
            if raw in (None, ""):
                continue
            try:
                val = float(str(raw).replace(",", ""))
            except ValueError:
                if "free" in str(raw).lower():
                    free = True
                continue
            if val == 0:
                free = True  # zero is free in any currency (Luma reports free tickets as 0 USD)
            elif cur == "INR":
                prices.append(val)
    if free:
        return 0, True
    if prices:
        return int(min(prices)), False
    return None, False  # unknown, not "paid"


def _in_city(city: str, loc: dict) -> bool:
    addr = loc.get("address") if isinstance(loc.get("address"), dict) else {}
    hay = " ".join(str(x) for x in [addr.get("addressLocality"), addr.get("addressRegion"),
                                    addr.get("streetAddress"), loc.get("name"),
                                    loc.get("address") if isinstance(loc.get("address"), str) else ""]
                   if x).lower()
    return any(a in hay for a in CITY_ALIASES[city])


def _locality(city: str, loc: dict, default: str | None) -> str | None:
    addr = loc.get("address") if isinstance(loc.get("address"), dict) else {}
    raw = _text(addr.get("addressLocality"))
    if raw:
        low = raw.lower()
        if city == "delhi-ncr":
            for a in CITY_ALIASES[city]:
                if a in low:
                    return LOCALITY_CANON.get(a, a.title())
        return LOCALITY_CANON.get(low, raw)
    return default


def dedupe_key(title: str, start: int, city: str) -> str:
    t = re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()
    day = datetime.fromtimestamp(start, IST).date().isoformat()
    return f"{city}|{day}|{t}"


def normalize(ev: dict, page: Page, now: int) -> dict | None:
    """Return an events row, or None when the event is unusable (online, past, other city, broken)."""
    title = _text(ev.get("name"))
    url = ev.get("url") or ev.get("@id")
    start = parse_start(ev.get("startDate"))
    if not title or not url or not start:
        return None
    starts_at, has_time = start
    end = parse_start(ev.get("endDate"))
    ends_at = end[0] if end and end[0] >= starts_at else None
    # Date-only events last until the end of their final day (same rule as sql.archive_past).
    over = (ends_at or starts_at + 6 * 3600) if has_time else (ends_at or starts_at) + 86400
    if over < now:
        return None
    mode = str(ev.get("eventAttendanceMode", ""))
    loc = _first(ev.get("location")) or {}
    if not isinstance(loc, dict) or (mode.endswith("OnlineEventAttendanceMode")) \
            or loc.get("@type") == "VirtualLocation":
        return None
    if not _in_city(page.city, loc):
        return None

    geo = loc.get("geo") if isinstance(loc.get("geo"), dict) else {}
    try:
        lat = float(geo["latitude"]) if geo.get("latitude") not in (None, "") else None
        lng = float(geo["longitude"]) if geo.get("longitude") not in (None, "") else None
    except (TypeError, ValueError):
        lat = lng = None

    desc = _text(ev.get("description"))
    price_min, is_free = _price(ev.get("offers"))
    if ev.get("isAccessibleForFree") in (True, "true", "True"):
        price_min, is_free = 0, True
    image = _first(ev.get("image"))
    if isinstance(image, dict):
        image = image.get("url")
    src_url = canonical_url(str(url))

    return {
        "id": hashlib.sha1(f"{page.source}|{src_url}".encode()).hexdigest()[:16],
        "source": page.source,
        "source_url": src_url,
        "title": title[:200],
        "description": desc[:600] if desc else None,
        "starts_at": starts_at,
        "ends_at": ends_at,
        "has_time": has_time,
        "city": page.city,
        "locality": _locality(page.city, loc, page.locality),
        "venue": (_text(loc.get("name")) or "")[:150] or None,
        "lat": lat,
        "lng": lng,
        "price_min": price_min,
        "is_free": is_free,
        "category": categorize(title, desc),
        "tags": None,
        "image_url": image if isinstance(image, str) and image.startswith("http") else None,
        "dedupe_key": dedupe_key(title, starts_at, page.city),
        "status": "active",
        "updated_at": now,
    }
