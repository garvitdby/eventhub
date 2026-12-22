# EventHub

Every event in Delhi NCR and Bengaluru in one place. EventHub lists events gathered from public event platforms and links each one to its original booking page. Running cost is zero: Cloudflare Workers + D1 on the free plan, and scrapers and ML jobs on GitHub Actions.

## Layout
- `web/`: Astro SSR site on Cloudflare Workers (D1 via Drizzle)
- `scrapers/`, `ml/`, `chat-worker/`: added in later phases

## Local development
```sh
cd web
npm install
npm run db:migrate:local   # create tables in the local D1
npm run dev                # http://localhost:4321
```
Change the schema in `web/src/db/schema.ts`, then run `npm run db:generate`.
