import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getApprovedUnmessagedLeads, markLeadMessaged, type Lead } from '../lib/supabase.ts';
import { addLeadToCampaign } from '../lib/instantly.ts';

// Vercel function config: allow up to 5 min for batches of leads.
// Hobby plan caps at 10s — on Hobby, keep `limit` small (≤5).
export const maxDuration = 300;

interface PushError {
  lead_id: string;
  reason: string;
}

function splitName(fullName: string): { first: string; last: string } {
  const parts = (fullName ?? '').trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0], last: '' };
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const expected = process.env.PUSH_TRIGGER_SECRET ?? '';
  const auth = (req.headers.authorization ?? '').trim();
  if (!expected || auth !== `Bearer ${expected}`) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const campaignId = process.env.INSTANTLY_CAMPAIGN_ID;
  if (!campaignId) {
    return res.status(500).json({ error: 'INSTANTLY_CAMPAIGN_ID not configured' });
  }

  const apiKey = process.env.INSTANTLY_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'INSTANTLY_API_KEY not configured' });
  }

  const body = (req.body ?? {}) as { limit?: number; project?: string };
  const limit = typeof body.limit === 'number' && body.limit > 0 ? body.limit : 100;
  const project = body.project;

  let leads: Lead[];
  try {
    leads = await getApprovedUnmessagedLeads(limit, project);
  } catch (err) {
    console.error('[push] supabase read error:', err);
    return res.status(500).json({ error: 'supabase_read_failed' });
  }

  let pushed = 0;
  const errors: PushError[] = [];

  for (const lead of leads) {
    if (!lead.personal_email) {
      errors.push({ lead_id: lead.id, reason: 'no personal_email (skipped)' });
      continue;
    }
    const { first, last } = splitName(lead.full_name);
    const result = await addLeadToCampaign(
      campaignId,
      {
        email: lead.personal_email,
        first_name: first,
        last_name: last,
        company_name: lead.company,
      },
      apiKey,
    );

    if (!result.success) {
      console.error('[push] lead %s instantly failed: %s', lead.id, result.error);
      errors.push({ lead_id: lead.id, reason: result.error ?? 'unknown Instantly error' });
      continue;
    }

    try {
      await markLeadMessaged(lead.id);
      pushed++;
    } catch (err) {
      console.error('[push] lead %s marked failed: %s', lead.id, (err as Error).message);
      errors.push({ lead_id: lead.id, reason: `pushed to Instantly but Supabase mark failed: ${(err as Error).message}` });
    }
  }

  return res.status(200).json({
    pushed,
    skipped: leads.length - pushed - errors.length,
    errors,
  });
}
