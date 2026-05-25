import { describe, it, expect, vi, beforeEach } from 'vitest';
import handler from '../api/webhook.ts';
import * as supabaseLib from '../lib/supabase.ts';

function makeReqRes(opts: { method?: string; auth?: string; body?: any } = {}) {
  const req: any = {
    method: opts.method ?? 'POST',
    headers: { authorization: opts.auth ?? '' },
    body: opts.body ?? {},
  };
  const res: any = {
    statusCode: 0,
    body: null as unknown,
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    send(payload: unknown) { this.body = payload; return this; },
  };
  return { req, res };
}

describe('POST /api/webhook', () => {
  beforeEach(() => {
    process.env.INSTANTLY_WEBHOOK_SECRET = 'topsecret';
    vi.restoreAllMocks();
  });

  it('returns 405 for non-POST', async () => {
    const { req, res } = makeReqRes({ method: 'GET' });
    await handler(req, res);
    expect(res.statusCode).toBe(405);
  });

  it('returns 401 when authorization header missing', async () => {
    const { req, res } = makeReqRes({ auth: '' });
    await handler(req, res);
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when bearer secret is wrong', async () => {
    const { req, res } = makeReqRes({ auth: 'Bearer wrong' });
    await handler(req, res);
    expect(res.statusCode).toBe(401);
  });

  it('email_sent → calls updateLeadByEmail with Messaged + messaged_date', async () => {
    const spy = vi.spyOn(supabaseLib, 'updateLeadByEmail').mockResolvedValue({ matched: true });
    const { req, res } = makeReqRes({
      auth: 'Bearer topsecret',
      body: { event_type: 'email_sent', lead_email: 'a@b.com' },
    });
    await handler(req, res);
    expect(res.statusCode).toBe(200);
    expect(spy).toHaveBeenCalledWith('a@b.com', expect.objectContaining({
      outreach_status: 'Messaged',
      messaged_date: expect.any(String),
    }));
  });

  it('email_replied → calls updateLeadByEmail with replied_date + reply_type', async () => {
    const spy = vi.spyOn(supabaseLib, 'updateLeadByEmail').mockResolvedValue({ matched: true });
    const { req, res } = makeReqRes({
      auth: 'Bearer topsecret',
      body: { event_type: 'email_replied', lead_email: 'a@b.com', reply_type: 'positive' },
    });
    await handler(req, res);
    expect(res.statusCode).toBe(200);
    expect(spy).toHaveBeenCalledWith('a@b.com', expect.objectContaining({
      replied_date: expect.any(String),
      reply_type: 'positive',
    }));
  });

  it('email_opened → 200 no-op (does not call updateLeadByEmail)', async () => {
    const spy = vi.spyOn(supabaseLib, 'updateLeadByEmail').mockResolvedValue({ matched: true });
    const { req, res } = makeReqRes({
      auth: 'Bearer topsecret',
      body: { event_type: 'email_opened', lead_email: 'a@b.com' },
    });
    await handler(req, res);
    expect(res.statusCode).toBe(200);
    expect(spy).not.toHaveBeenCalled();
  });

  it('unknown event_type → 200 no-op', async () => {
    const spy = vi.spyOn(supabaseLib, 'updateLeadByEmail').mockResolvedValue({ matched: true });
    const { req, res } = makeReqRes({
      auth: 'Bearer topsecret',
      body: { event_type: 'mystery', lead_email: 'a@b.com' },
    });
    await handler(req, res);
    expect(res.statusCode).toBe(200);
    expect(spy).not.toHaveBeenCalled();
  });

  it('no lead matched → still 200 (no retry storms)', async () => {
    vi.spyOn(supabaseLib, 'updateLeadByEmail').mockResolvedValue({ matched: false });
    const { req, res } = makeReqRes({
      auth: 'Bearer topsecret',
      body: { event_type: 'email_sent', lead_email: 'nobody@nowhere.com' },
    });
    await handler(req, res);
    expect(res.statusCode).toBe(200);
  });

  it('missing lead_email → 400', async () => {
    const { req, res } = makeReqRes({
      auth: 'Bearer topsecret',
      body: { event_type: 'email_sent' },
    });
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });
});
