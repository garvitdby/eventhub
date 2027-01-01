import json
import re
import sqlite3
from pathlib import Path

from eventhub_scrapers import sql
from eventhub_scrapers.categorize import categorize
from eventhub_scrapers.dedupe import dedupe
from eventhub_scrapers.jsonld import extract_events
from eventhub_scrapers.normalize import CITY_ALIASES, normalize, parse_start
from eventhub_scrapers.sources import PAGES, Page

NOW = 1766000000  # 2025-12-17, before every fixture event
MIGRATIONS = Path(__file__).resolve().parents[2] / "web" / "migrations"
BLR_LUMA = Page("luma", "bengaluru", None, "https://luma.com/bengaluru")
BLR_AE = Page("allevents", "bengaluru", None, "https://allevents.in/bangalore/all")
DEL_AE = Page("allevents", "delhi-ncr", "Gurugram", "https://allevents.in/gurgaon/all")


def place(locality, name="Venue", region="KA", lat=None):
    p = {"@type": "Place", "name": name,
         "address": {"@type": "PostalAddress", "addressLocality": locality, "addressRegion": region}}
    if lat:
        p["geo"] = {"@type": "GeoCoordinates", "latitude": lat, "longitude": 77.6}
    return p


def html_with(*blocks):
    tags = "".join(f'<script type="application/ld+json">{json.dumps(b)}</script>' for b in blocks)
    return f"<html><head>{tags}</head><body></body></html>"


LUMA_EVENT = {"@type": "Event", "name": "AI Builders Meetup", "startDate": "2026-12-22T15:30:00.000+05:30",
              "endDate": "2026-12-22T18:00:00.000+05:30", "url": "https://luma.com/abc123",
              "location": place("Bengaluru", "Autonomize AI", lat=12.97),
              "offers": [{"@type": "Offer", "price": 0, "priceCurrency": "usd"}],
              "image": ["https://images.lumacdn.com/x.jpg"]}


def test_extract_handles_itemlist_list_and_noise():
    page = html_with(
        {"@type": "ItemList", "itemListElement": [{"@type": "ListItem", "item": LUMA_EVENT}]},
        [{"@type": "MusicEvent", "name": "Gig", "startDate": "2026-12-25"}],
        {"@type": "BreadcrumbList", "itemListElement": []},
    ) + '<script type="application/ld+json">{broken</script>'
    names = [e["name"] for e in extract_events(page)]
    assert names == ["AI Builders Meetup", "Gig"]


def test_parse_start_timezones():
    assert parse_start("2026-12-22T15:30:00+05:30") == (1797933600, True)
    assert parse_start("2026-12-22T10:00:00.000Z") == (1797933600, True)
    assert parse_start("2026-12-22") == (1797877800, False)  # midnight IST
    assert parse_start("not a date") is None


def test_normalize_luma_event():
    row = normalize(LUMA_EVENT, BLR_LUMA, NOW)
    assert row["title"] == "AI Builders Meetup"
    assert row["is_free"] is True and row["price_min"] == 0
    assert row["category"] == "tech"
    assert row["locality"] == "Bengaluru" and row["lat"] == 12.97
    assert row["source_url"] == "https://luma.com/abc123"
    assert row["dedupe_key"] == "bengaluru|2026-12-22|ai builders meetup"


def test_normalize_filters_online_past_and_other_city():
    online = {**LUMA_EVENT, "eventAttendanceMode": "https://schema.org/OnlineEventAttendanceMode"}
    past = {**LUMA_EVENT, "startDate": "2020-01-01T10:00:00Z", "endDate": None}
    elsewhere = {**LUMA_EVENT, "location": place("Mumbai", region="MH")}
    for ev in (online, past, elsewhere):
        assert normalize(ev, BLR_LUMA, NOW) is None


def test_normalize_new_cities():
    def row(city, locality):
        page = Page("allevents", city, None, f"https://allevents.in/{city}/all")
        return normalize({**LUMA_EVENT, "location": place(locality, region="")}, page, NOW)
    assert row("mumbai", "Bombay")["locality"] == "Mumbai"
    assert row("mumbai", "Navi Mumbai")["locality"] == "Navi Mumbai"
    assert row("mumbai", "Thane")["city"] == "mumbai"
    assert row("hyderabad", "Secunderabad")["city"] == "hyderabad"
    assert row("mumbai", "Pune") is None and row("hyderabad", "Mumbai") is None


def test_cities_match_the_site():
    site = (MIGRATIONS.parent / "src" / "lib" / "site.ts").read_text(encoding="utf-8")
    block = site.split("const cities = {")[1].split("} satisfies")[0]
    slugs = set(re.findall(r"^\s*'?([a-z-]+)'?: \{", block, re.M))
    assert slugs == set(CITY_ALIASES) == {p.city for p in PAGES}


def test_normalize_ncr_locality_and_paid_price():
    ev = {"@type": "Event", "name": "Daily Ka Kaam Hai - Stand-up", "startDate": "2026-12-25",
          "url": "https://allevents.in/gurgaon/x/1?ref=home",
          "location": place("Gurgaon", "Kingdom of Dreams", "HR"),
          "offers": {"@type": "AggregateOffer", "lowPrice": "1,499", "priceCurrency": "INR"}}
    row = normalize(ev, DEL_AE, NOW)
    assert row["locality"] == "Gurugram"
    assert row["price_min"] == 1499 and row["is_free"] is False
    assert row["has_time"] is False and row["category"] == "comedy"
    assert row["source_url"] == "https://allevents.in/gurgaon/x/1"


def test_price_unknown_is_not_paid():
    ev = {k: v for k, v in LUMA_EVENT.items() if k != "offers"}
    row = normalize(ev, BLR_LUMA, NOW)
    assert row["price_min"] is None and row["is_free"] is False
    row = normalize({**ev, "isAccessibleForFree": True}, BLR_LUMA, NOW)
    assert row["is_free"] is True


def test_dedupe_prefers_original_platform():
    luma = normalize(LUMA_EVENT, BLR_LUMA, NOW)
    copy = {**LUMA_EVENT, "name": "AI Builders Meetup!", "url": "https://allevents.in/bangalore/ai/9"}
    ae = normalize(copy, BLR_AE, NOW)
    other = normalize({**LUMA_EVENT, "name": "Pottery Workshop", "url": "https://luma.com/p"}, BLR_LUMA, NOW)
    out = dedupe([ae, luma, other])
    assert len(out) == 2
    assert {r["source"] for r in out} == {"luma"}


def test_categorize_whole_words_and_order():
    assert categorize("Sunday Pottery Painting") == "art"
    assert categorize("Thai Food Tasting in Dubai") == "food"  # no "ai" substring match
    assert categorize("New Year's Bhajan Clubbing") == "spiritual"
    assert categorize("Game On at Terrace - India vs Sri Lanka | 2nd T20I") == "sports"
    assert categorize("Something Unusual") == "other"
    assert categorize("Something Unusual", "A hands-on GenAI session") == "tech"


def test_upsert_sql_runs_on_real_schema():
    db = sqlite3.connect(":memory:")
    for f in sorted(MIGRATIONS.glob("*.sql")):
        db.executescript(f.read_text().replace("--> statement-breakpoint", ""))
    row = normalize(LUMA_EVENT, BLR_LUMA, NOW)
    row["title"] = "Rock'n'Roll Night; DROP TABLE events; --"
    db.executescript(sql.upsert(row))
    # Same event from another source (new id, same dedupe_key) updates instead of failing.
    db.executescript(sql.upsert({**row, "id": "other", "source": "allevents", "venue": "New Venue"}))
    db.execute("UPDATE events SET status = 'hidden'")
    db.executescript(sql.upsert({**row, "id": "other"}))  # re-scrape keeps it hidden
    rows = db.execute("SELECT title, venue, status, has_time FROM events").fetchall()
    assert rows == [("Rock'n'Roll Night; DROP TABLE events; --", "Autonomize AI", "hidden", 1)]
    db.executescript(sql.archive_past(row["starts_at"] + 10 ** 6))
    db.execute("UPDATE events SET status = 'active'")
    db.executescript(sql.archive_past(row["starts_at"] + 10 ** 6))
    assert db.execute("SELECT status FROM events").fetchone() == ("archived",)


def _schema_db():
    db = sqlite3.connect(":memory:")
    for f in sorted(MIGRATIONS.glob("*.sql")):
        db.executescript(f.read_text().replace("--> statement-breakpoint", ""))
    return db


def test_date_only_event_lasts_its_whole_day():
    midnight = 1797877800  # 2026-12-22 00:00 IST
    ev = {**LUMA_EVENT, "startDate": "2026-12-22", "endDate": None}
    same_day_end = {**ev, "endDate": "2026-12-22"}
    for e in (ev, same_day_end):
        evening, next_day = midnight + 20 * 3600, midnight + 86401
        row = normalize(e, BLR_LUMA, evening)
        assert row is not None and normalize(e, BLR_LUMA, next_day) is None
        db = _schema_db()
        db.executescript(sql.upsert(row))
        db.executescript(sql.archive_past(evening))
        assert db.execute("SELECT status FROM events").fetchone() == ("active",)
        db.executescript(sql.archive_past(next_day))
        assert db.execute("SELECT status FROM events").fetchone() == ("archived",)


def test_rescrape_keeps_locked_edits():
    db = _schema_db()
    row = normalize(LUMA_EVENT, BLR_LUMA, NOW)
    db.executescript(sql.upsert(row))
    db.execute("UPDATE events SET venue = 'Fixed Venue', locked = 1")
    db.executescript(sql.upsert({**row, "venue": "Wrong"}))
    db.executescript(sql.upsert({**row, "id": "other", "venue": "Wrong"}))
    assert db.execute("SELECT venue FROM events").fetchall() == [("Fixed Venue",)]


def test_id_and_dedupe_key_match_the_web_form():
    # Same expected values as web/tests/submission.test.ts.
    row = normalize({**LUMA_EVENT, "name": "Rock'n'Roll Night — 2nd Edition!"}, BLR_LUMA, NOW)
    assert row["id"] == "b39c0e4ac84a84fa"
    assert row["dedupe_key"] == "bengaluru|2026-12-22|rock n roll night 2nd edition"


def test_groups_and_messages_are_erased_30_days_after_the_event():
    db = _schema_db()
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("INSERT INTO users VALUES ('u', 'g', 'u@example.com', 'U', 1, 1)")
    row = normalize(LUMA_EVENT, BLR_LUMA, NOW)
    db.executescript(sql.upsert(row))
    db.execute("INSERT INTO pods VALUES ('p', ?, 'friends', 1)", (row["id"],))
    db.execute("INSERT INTO pod_members (id, pod_id, event_id, user_id, person_key, name, joined_at) VALUES ('m', 'p', ?, 'u', 'k', 'U', 1)", (row["id"],))
    db.execute("INSERT INTO messages (pod_id, user_id, person_key, name, text, created_at) VALUES ('p', 'u', 'k', 'U', 'hi', 1)")
    db.commit()
    end = row["ends_at"] or row["starts_at"]
    count = "SELECT (SELECT count(*) FROM pods) + (SELECT count(*) FROM pod_members) + (SELECT count(*) FROM messages)"
    db.executescript(sql.erase_old_groups(end + 30 * 86400))
    assert db.execute(count).fetchone() == (3,)
    db.executescript(sql.erase_old_groups(end + 30 * 86400 + 1))
    assert db.execute(count).fetchone() == (0,)


def test_chats_are_erased_90_days_after_the_last_message_or_7_after_ending():
    db = _schema_db()
    db.execute("PRAGMA foreign_keys = ON")
    for u in ("u", "v"):
        db.execute("INSERT INTO users VALUES (?, ?, 'u@example.com', 'U', 1, 1)", (u, u))
    db.execute("INSERT INTO chats (id, event_id, a_id, b_id, a_key, b_key, a_name, b_name, created_at, last_at) VALUES ('c', 'e', 'u', 'v', 'k', 'l', 'U', 'V', 1, 1000)")
    db.execute("INSERT INTO chat_messages (chat_id, user_id, text, created_at) VALUES ('c', 'u', 'hi', 1000)")
    db.commit()
    count = "SELECT (SELECT count(*) FROM chats) + (SELECT count(*) FROM chat_messages)"
    db.executescript(sql.erase_old_chats(1000 + 90 * 86400))
    assert db.execute(count).fetchone() == (2,)
    db.executescript(sql.erase_old_chats(1000 + 90 * 86400 + 1))
    assert db.execute(count).fetchone() == (0,)
    db.execute("INSERT INTO chats (id, event_id, a_id, b_id, a_key, b_key, a_name, b_name, created_at, last_at, ended_at, ended_by) VALUES ('d', 'e', 'u', 'v', 'k', 'l', 'U', 'V', 1, 1000, 2000, 'a')")
    db.execute("INSERT INTO chat_messages (chat_id, user_id, text, created_at) VALUES ('d', 'u', 'hi', 1000)")
    db.commit()
    db.executescript(sql.erase_old_chats(2000 + 7 * 86400))
    assert db.execute(count).fetchone() == (2,)
    db.executescript(sql.erase_old_chats(2000 + 7 * 86400 + 1))
    assert db.execute(count).fetchone() == (0,)
