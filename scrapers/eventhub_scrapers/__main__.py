"""python -m eventhub_scrapers [--dry-run] [--sql-out FILE]

Default: scrape all pages and upsert into the remote D1 (needs CF_ACCOUNT_ID, D1_DATABASE_ID, CF_API_TOKEN).
--sql-out FILE: write the SQL instead (load it into the local D1 for development).
--dry-run: print a summary only.
"""
import argparse
import sys
import time
from collections import Counter

from . import sql
from .dedupe import dedupe
from .fetch import Fetcher
from .jsonld import extract_events
from .normalize import normalize
from .sources import PAGES


def scrape(now: int) -> tuple[list[dict], list[str]]:
    f = Fetcher()
    rows: list[dict] = []
    failed: list[str] = []
    for page in PAGES:
        html = f.get(page.url)
        if html is None:
            failed.append(page.url)
            continue
        raw = extract_events(html)
        got = [r for r in (normalize(e, page, now) for e in raw) if r]
        print(f"{page.source:<10} {page.city:<10} {len(raw):>3} found, {len(got):>3} kept  {page.url}")
        rows.extend(got)
    return dedupe(rows), failed


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--sql-out")
    args = ap.parse_args()

    now = int(time.time())
    rows, failed = scrape(now)
    print(f"\n{len(rows)} unique events. By city: {dict(Counter(r['city'] for r in rows))}")
    print(f"By category: {dict(Counter(r['category'] for r in rows).most_common())}")
    if failed:
        print(f"{len(failed)} pages failed: {failed}")
    if not rows:
        print("No events scraped; leaving the database untouched.")
        return 1

    statements = [sql.upsert(r) for r in rows] + [sql.archive_past(now), sql.erase_old_groups(now), sql.erase_old_chats(now)]
    if args.dry_run:
        return 0
    if args.sql_out:
        with open(args.sql_out, "w", encoding="utf-8") as fh:
            fh.write("\n".join(statements) + "\n")
        print(f"Wrote {len(statements)} statements to {args.sql_out}")
        return 0
    from .d1 import run_sql
    run_sql(statements)
    print(f"Upserted {len(rows)} events into D1.")
    # A source breaking should be visible in CI without blocking the others.
    return 2 if len(failed) > len(PAGES) // 2 else 0


if __name__ == "__main__":
    sys.exit(main())
