# Outreach Bridge

A small Vercel project that links our Supabase leads database to Instantly's cold-email platform. Two jobs:

1. **Push approved leads to Instantly** when you're ready to send a batch (manual trigger).
2. **Track Instantly events back to Supabase** automatically — when an email is sent, replied to, or bounces, the dashboard updates without anyone doing anything.

You manage Instantly campaigns and decide when to ship. This project does the data plumbing.

---

## One-time setup

### 1. Run the Supabase migration

Open the Supabase project's SQL editor and run:

```sql
alter table public.leads add column if not exists personal_email text null;
create index if not exists idx_leads_personal_email_lower
  on public.leads (lower(personal_email));
```

This adds the `personal_email` column the bridge uses to match Instantly events
back to lead rows. Backfill emails for any leads you want shipped — either
manually in the dashboard or in the SQL editor.

### 2. Generate two secrets

These are random tokens that prevent anyone but you (and Instantly) from hitting the endpoints:

```bash
openssl rand -hex 32   # for PUSH_TRIGGER_SECRET
openssl rand -hex 32   # for INSTANTLY_WEBHOOK_SECRET
```

Save them somewhere safe (1Password, etc.). You'll paste them into Vercel and Instantly below.

### 3. Deploy to Vercel

From this folder:

```bash
npm install -g vercel
vercel login
vercel              # follow the prompts; accept defaults
```

When deployment finishes, copy the URL Vercel prints (e.g. `https://outreach-bridge-xxx.vercel.app`).

### 4. Set environment variables in Vercel

Go to your Vercel project → Settings → Environment Variables → add:

| Name | Value | Where to find |
|---|---|---|
| `SUPABASE_URL` | your project URL | Supabase project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | service role secret key | Supabase project Settings → API → service_role |
| `INSTANTLY_API_KEY` | your Instantly API key | Instantly → Settings → Integrations → API |
| `INSTANTLY_CAMPAIGN_ID` | the campaign UUID leads should go into | Instantly → open campaign, copy from URL |
| `PUSH_TRIGGER_SECRET` | the first secret from step 2 | you generated it |
| `INSTANTLY_WEBHOOK_SECRET` | the second secret from step 2 | you generated it |

After saving, redeploy (Vercel UI → Deployments → Redeploy) so the new env vars take effect.

### 5. Configure Instantly to send webhooks here

In Instantly:

1. Settings → Integrations → Webhooks → Add webhook
2. URL: `https://outreach-bridge-xxx.vercel.app/api/webhook` (use your Vercel URL)
3. Header: add `Authorization: Bearer <your INSTANTLY_WEBHOOK_SECRET>`
4. Subscribe to events: `email_sent`, `email_replied`, `email_bounced`
5. Save

---

## How to ship a batch

When you want to push the next batch of approved leads to Instantly, run this from anywhere with a terminal:

```bash
curl -X POST https://outreach-bridge-xxx.vercel.app/api/push \
     -H "Authorization: Bearer <your PUSH_TRIGGER_SECRET>" \
     -H "Content-Type: application/json" \
     -d '{"limit": 50}'
```

The response looks like:

```json
{
  "pushed": 47,
  "skipped": 0,
  "errors": [
    { "lead_id": "uuid-here", "reason": "Instantly 429: rate limited" }
  ]
}
```

Optional body parameters:
- `limit` (default 100) — max number of leads to push in this batch
- `project` (default: all) — filter by project name (e.g. `"Wiser"`)

The bridge only pushes leads where `status = 'approved'` AND `outreach_status = 'Haven't Messaged Yet'` AND `personal_email is not null`. Once a lead is pushed, its `outreach_status` flips to `Messaged` immediately so it isn't pushed again next time.

---

## What gets tracked automatically

After Instantly receives the leads and starts sending, every event flows back into the dashboard:

| Instantly event | Dashboard updates |
|---|---|
| email sent | `outreach_status = "Messaged"`, `messaged_date` timestamp |
| email replied | `replied_date` timestamp, `reply_type` set |
| email bounced | `outreach_status = "Will Not Message"` |
| email opened | (no field for this — ignored) |

You don't have to do anything to make this happen; Instantly fires the webhook and the bridge handles it.

---

## Verifying it works

Push one test lead first:

```bash
curl -X POST https://outreach-bridge-xxx.vercel.app/api/push \
     -H "Authorization: Bearer <PUSH_TRIGGER_SECRET>" \
     -d '{"limit": 1}'
```

Then:

1. Check Instantly — the lead should appear in the campaign
2. Check the dashboard — the lead's `outreach_status` should now be `Messaged`
3. When Instantly actually sends the email (per its schedule), the dashboard should get `messaged_date` filled in
4. If the lead replies, you'll see `replied_date` populate

---

## Troubleshooting

**"Pushed 0 leads"** — no leads match the criteria. Check that you have leads
with `status='approved'`, `outreach_status='Haven't Messaged Yet'`, and a
non-null `personal_email`.

**Dashboard isn't updating after Instantly sends** — most likely the email in
Supabase doesn't match what Instantly is using. The bridge does case-insensitive
trim-and-match, so trailing whitespace or capitalization usually isn't the
problem, but typos are. Check Vercel logs (Vercel UI → Deployments → click the
latest → Function Logs) for `[webhook] no lead matched`.

**401 unauthorized** — the secret you sent in the `Authorization` header
doesn't match the env var in Vercel. Check both sides.

**500 from /api/push** — likely a Supabase connection issue or wrong service
role key. Check Vercel Function Logs.

**Anything else** — copy the Vercel function log lines to Gian.

---

## Local development (optional)

If you ever want to test changes locally:

```bash
cd vercel-outreach-bridge
npm install
cp .env.example .env.local       # fill in real values
npm test                          # run unit tests
vercel dev                        # spin up both endpoints on localhost:3000
```
