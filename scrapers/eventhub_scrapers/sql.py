"""Build upsert SQL for D1. Values are inlined with SQLite literal escaping (D1 caps bound params at 100)."""

COLUMNS = ["id", "source", "source_url", "title", "description", "starts_at", "ends_at", "has_time",
           "city", "locality", "venue", "lat", "lng", "price_min", "is_free", "category", "tags",
           "image_url", "dedupe_key", "status", "updated_at"]
# Re-scrapes refresh facts but never resurrect an event a moderator hid.
UPDATABLE = [c for c in COLUMNS if c not in ("id", "status")]


def literal(v) -> str:
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float)):
        return repr(v)
    s = str(v).replace("\x00", "")
    return "'" + s.replace("'", "''") + "'"


def upsert(row: dict) -> str:
    cols = ", ".join(COLUMNS)
    vals = ", ".join(literal(row[c]) for c in COLUMNS)
    sets = ", ".join(f"{c} = excluded.{c}" for c in UPDATABLE)
    # No conflict target: covers both the primary key and the unique dedupe_key index.
    return f"INSERT INTO events ({cols}) VALUES ({vals}) ON CONFLICT DO UPDATE SET {sets};"


def archive_past(now: int) -> str:
    return (f"UPDATE events SET status = 'archived', updated_at = {now} "
            f"WHERE status = 'active' AND COALESCE(ends_at, starts_at + 21600) < {now};")
