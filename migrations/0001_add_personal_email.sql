-- 0001_add_personal_email.sql
-- Adds the join key the webhook uses to match Instantly events to lead rows.
-- Run once in the Supabase SQL editor.

alter table public.leads
  add column if not exists personal_email text null;

-- Functional index supports case-insensitive lookups from the webhook handler
-- without forcing the application to normalize emails on insert.
create index if not exists idx_leads_personal_email_lower
  on public.leads (lower(personal_email));
