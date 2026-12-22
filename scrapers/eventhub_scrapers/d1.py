"""Run SQL against Cloudflare D1 over its HTTP API. Credentials come from env vars only."""
import os

import httpx

CHUNK = 40  # statements per request


def run_sql(statements: list[str]) -> None:
    account = os.environ["CF_ACCOUNT_ID"]
    database = os.environ["D1_DATABASE_ID"]
    token = os.environ["CF_API_TOKEN"]
    url = f"https://api.cloudflare.com/client/v4/accounts/{account}/d1/database/{database}/query"
    with httpx.Client(headers={"Authorization": f"Bearer {token}"}, timeout=60) as c:
        for i in range(0, len(statements), CHUNK):
            r = c.post(url, json={"sql": "\n".join(statements[i:i + CHUNK])})
            body = r.json()
            if r.status_code != 200 or not body.get("success"):
                raise RuntimeError(f"D1 error: {body.get('errors') or r.text[:300]}")
