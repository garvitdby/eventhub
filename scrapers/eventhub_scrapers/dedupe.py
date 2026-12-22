"""Merge the same event listed on several platforms."""
from rapidfuzz import fuzz

from .sources import SOURCE_PRIORITY

FUZZY_THRESHOLD = 90


def _richness(row: dict) -> int:
    return sum(row.get(k) is not None for k in ("description", "lat", "price_min", "image_url", "locality"))


def _better(a: dict, b: dict) -> dict:
    ka = (SOURCE_PRIORITY.get(a["source"], 99), -_richness(a))
    kb = (SOURCE_PRIORITY.get(b["source"], 99), -_richness(b))
    return a if ka <= kb else b


def dedupe(rows: list[dict]) -> list[dict]:
    """Same city + same day + near-identical title => one event, from the preferred source."""
    by_day: dict[str, list[dict]] = {}
    for row in rows:
        city, day, _ = row["dedupe_key"].split("|", 2)
        bucket = by_day.setdefault(f"{city}|{day}", [])
        for i, kept in enumerate(bucket):
            same_id = kept["id"] == row["id"]
            t1, t2 = kept["dedupe_key"].split("|", 2)[2], row["dedupe_key"].split("|", 2)[2]
            if same_id or fuzz.token_set_ratio(t1, t2) >= FUZZY_THRESHOLD:
                winner = _better(kept, row)
                bucket[i] = {**winner, "dedupe_key": kept["dedupe_key"]}
                break
        else:
            bucket.append(row)
    return [r for b in by_day.values() for r in b]
