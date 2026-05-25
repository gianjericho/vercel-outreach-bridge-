import type { VercelRequest, VercelResponse } from '@vercel/node';
import { eventToUpdate, type InstantlyEvent } from '../lib/events.ts';
import { updateLeadByEmail } from '../lib/supabase.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  // Auth: shared bearer secret configured in Instantly's webhook UI
  const expected = process.env.INSTANTLY_WEBHOOK_SECRET ?? '';
  const auth = (req.headers.authorization ?? '').trim();
  if (!expected || auth !== `Bearer ${expected}`) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const event = req.body as InstantlyEvent | undefined;
  if (!event || typeof event.lead_email !== 'string' || !event.lead_email.trim()) {
    return res.status(400).json({ error: 'lead_email required' });
  }

  const update = eventToUpdate(event);
  if (!update) {
    // email_opened or unknown — acknowledge without writing
    return res.status(200).json({ status: 'ignored', event_type: event.event_type });
  }

  try {
    const result = await updateLeadByEmail(event.lead_email, update);
    if (!result.matched) {
      // Log and return 200 so Instantly doesn't retry
      console.warn(`[webhook] no lead matched for email=${event.lead_email}`);
      return res.status(200).json({ status: 'no_match', lead_email: event.lead_email });
    }
    return res.status(200).json({ status: 'updated' });
  } catch (err) {
    console.error('[webhook] supabase error:', err);
    return res.status(500).json({ error: 'supabase_error' });
  }
}
