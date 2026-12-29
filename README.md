# EventHub

Every event in Delhi NCR, Bengaluru, Mumbai and Hyderabad in one place. EventHub lists events gathered from public event platforms and links each one to its original booking page. Running cost is zero: Cloudflare Workers + D1 on the free plan, and scrapers and ML jobs on GitHub Actions.

## Layout
- `web/`: Astro SSR site on Cloudflare Workers (D1 via Drizzle)
- `scrapers/`: Python scrapers that read schema.org Event JSON-LD from public listing pages (run in GitHub Actions, started every 6h by a Cloudflare Cron Trigger)
- `ml/`, `chat-worker/`: added in later phases

## Local development
```sh
cd web
npm install
npm run db:migrate:local   # create tables in the local D1
npm run dev                # http://localhost:4321
```
Change the schema in `web/src/db/schema.ts`, then run `npm run db:generate`.

## Scrapers
```sh
cd scrapers
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # .venv/bin on macOS/Linux
.venv/Scripts/python -m pytest -q
.venv/Scripts/python -m eventhub_scrapers --dry-run                            # summary only
.venv/Scripts/python -m eventhub_scrapers --sql-out ../web/.cloudflare/seed.sql
cd ../web && npm run seed:local                                                 # load into local D1
```
Sources and pages live in `scrapers/eventhub_scrapers/sources.py`. A new source works without new code if its listing page publishes Event JSON-LD.

The production run (`.github/workflows/scrape.yml`) needs two repo secrets: `CF_ACCOUNT_ID` and `CF_API_TOKEN` (a token scoped to **Account > D1 > Edit** only).

## Data policy
- Only public listing pages that robots.txt allows. Requests are throttled to one every 3 s per site.
- Only event facts are stored (title, time, venue, price). Every listing links to the original page for details and booking. Images are hotlinked, never copied.
- Organizers can ask for a listing to be removed. Hidden events stay hidden on later scrapes.
