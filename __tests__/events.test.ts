import { describe, it, expect } from 'vitest';
import { eventToUpdate } from '../lib/events.ts';

describe('eventToUpdate', () => {
  it('email_sent → outreach_status Messaged + messaged_date', () => {
    const u = eventToUpdate({ event_type: 'email_sent', lead_email: 'a@b.com' });
    expect(u?.outreach_status).toBe('Messaged');
    expect(typeof u?.messaged_date).toBe('string');
    // ISO 8601 timestamp
    expect(u?.messaged_date).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('email_replied → replied_date + reply_type from payload', () => {
    const u = eventToUpdate({
      event_type: 'email_replied',
      lead_email: 'a@b.com',
      reply_type: 'positive',
    });
    expect(typeof u?.replied_date).toBe('string');
    expect(u?.reply_type).toBe('positive');
  });

  it('email_replied → reply_type defaults to "reply" when payload omits it', () => {
    const u = eventToUpdate({ event_type: 'email_replied', lead_email: 'a@b.com' });
    expect(u?.reply_type).toBe('reply');
  });

  it('email_bounced → outreach_status Will Not Message', () => {
    const u = eventToUpdate({ event_type: 'email_bounced', lead_email: 'a@b.com' });
    expect(u?.outreach_status).toBe('Will Not Message');
  });

  it('email_opened → null (no-op)', () => {
    const u = eventToUpdate({ event_type: 'email_opened', lead_email: 'a@b.com' });
    expect(u).toBeNull();
  });

  it('unknown event_type → null (no-op)', () => {
    const u = eventToUpdate({ event_type: 'some_new_event', lead_email: 'a@b.com' });
    expect(u).toBeNull();
  });
});
