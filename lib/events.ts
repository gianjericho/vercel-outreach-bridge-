// Instantly webhook payloads always include event_type and lead_email; other
// fields vary by event. We accept a permissive shape and return a partial
// Supabase update — null means "do nothing".

export interface InstantlyEvent {
  event_type: string;
  lead_email: string;
  reply_type?: string;
  [key: string]: unknown;
}

export interface LeadUpdate {
  outreach_status?: string;
  messaged_date?: string;
  replied_date?: string;
  reply_type?: string;
}

export function eventToUpdate(event: InstantlyEvent): LeadUpdate | null {
  const now = new Date().toISOString();
  switch (event.event_type) {
    case 'email_sent':
      return { outreach_status: 'Messaged', messaged_date: now };
    case 'email_replied':
      return { replied_date: now, reply_type: event.reply_type ?? 'reply' };
    case 'email_bounced':
      return { outreach_status: 'Will Not Message' };
    default:
      // email_opened and any other event type are no-ops
      return null;
  }
}
