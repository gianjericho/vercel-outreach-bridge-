import { describe, it, expect, vi, beforeEach } from 'vitest';
import handler from '../api/push.ts';
import * as supabaseLib from '../lib/supabase.ts';
import * as instantlyLib from '../lib/instantly.ts';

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
  };
  return { req, res };
}

describe('POST /api/push', () => {
  beforeEach(() => {
    process.env.PUSH_TRIGGER_SECRET = 'pushsecret';
    process.env.INSTANTLY_CAMPAIGN_ID = 'campaign-1';
    process.env.INSTANTLY_API_KEY = 'inst-key';
    vi.restoreAllMocks();
  });

  it('returns 405 for non-POST', async () => {
    const { req, res } = makeReqRes({ method: 'GET' });
    await handler(req, res);
    expect(res.statusCode).toBe(405);
  });

  it('returns 401 when bearer secret is wrong', async () => {
    const { req, res } = makeReqRes({ auth: 'Bearer wrong' });
    await handler(req, res);
    expect(res.statusCode).toBe(401);
  });

  it('returns 500 when INSTANTLY_API_KEY is not configured', async () => {
    delete process.env.INSTANTLY_API_KEY;
    const { req, res } = makeReqRes({ auth: 'Bearer pushsecret' });
    await handler(req, res);
    expect(res.statusCode).toBe(500);
    expect((res.body as any).error).toBe('INSTANTLY_API_KEY not configured');
  });

  it('pushes each lead to Instantly and marks Messaged', async () => {
    const leads = [
      { id: 'l1', full_name: 'Alice Brown', company: 'Acme', role: 'CEO', personal_email: 'a@b.com', project: 'Wiser' },
      { id: 'l2', full_name: 'Bob Carter', company: 'Beta', role: 'CPO', personal_email: 'b@c.com', project: 'Wiser' },
    ];
    vi.spyOn(supabaseLib, 'getApprovedUnmessagedLeads').mockResolvedValue(leads as any);
    const addSpy = vi.spyOn(instantlyLib, 'addLeadToCampaign').mockResolvedValue({ success: true });
    const markSpy = vi.spyOn(supabaseLib, 'markLeadMessaged').mockResolvedValue();

    const { req, res } = makeReqRes({ auth: 'Bearer pushsecret', body: { limit: 50 } });
    await handler(req, res);

    expect(res.statusCode).toBe(200);
    expect(addSpy).toHaveBeenCalledTimes(2);
    expect(markSpy).toHaveBeenCalledTimes(2);
    expect((res.body as any).pushed).toBe(2);
    expect((res.body as any).errors).toEqual([]);
  });

  it('splits first/last name from full_name', async () => {
    const lead = { id: 'l1', full_name: 'Alice Brown Smith', company: 'Acme', role: 'CEO', personal_email: 'a@b.com', project: 'Wiser' };
    vi.spyOn(supabaseLib, 'getApprovedUnmessagedLeads').mockResolvedValue([lead] as any);
    vi.spyOn(supabaseLib, 'markLeadMessaged').mockResolvedValue();
    const addSpy = vi.spyOn(instantlyLib, 'addLeadToCampaign').mockResolvedValue({ success: true });

    const { req, res } = makeReqRes({ auth: 'Bearer pushsecret' });
    await handler(req, res);

    expect(addSpy).toHaveBeenCalledWith('campaign-1', expect.objectContaining({
      email: 'a@b.com',
      first_name: 'Alice',
      last_name: 'Brown Smith',
      company_name: 'Acme',
    }), expect.anything());
  });

  it('records errors and does not mark Messaged on Instantly failure', async () => {
    const lead = { id: 'l1', full_name: 'A', company: 'X', role: null, personal_email: 'a@b.com', project: 'Wiser' };
    vi.spyOn(supabaseLib, 'getApprovedUnmessagedLeads').mockResolvedValue([lead] as any);
    vi.spyOn(instantlyLib, 'addLeadToCampaign').mockResolvedValue({ success: false, error: 'Instantly 429: rate limited' });
    const markSpy = vi.spyOn(supabaseLib, 'markLeadMessaged').mockResolvedValue();

    const { req, res } = makeReqRes({ auth: 'Bearer pushsecret' });
    await handler(req, res);

    expect(markSpy).not.toHaveBeenCalled();
    expect((res.body as any).pushed).toBe(0);
    expect((res.body as any).errors).toHaveLength(1);
    expect((res.body as any).errors[0].lead_id).toBe('l1');
    expect((res.body as any).errors[0].reason).toContain('429');
  });

  it('honours limit and project from body', async () => {
    const getSpy = vi.spyOn(supabaseLib, 'getApprovedUnmessagedLeads').mockResolvedValue([]);
    const { req, res } = makeReqRes({
      auth: 'Bearer pushsecret',
      body: { limit: 5, project: 'Wiser' },
    });
    await handler(req, res);
    expect(getSpy).toHaveBeenCalledWith(5, 'Wiser');
  });

  it('defaults limit to 100 when omitted', async () => {
    const getSpy = vi.spyOn(supabaseLib, 'getApprovedUnmessagedLeads').mockResolvedValue([]);
    const { req, res } = makeReqRes({ auth: 'Bearer pushsecret', body: {} });
    await handler(req, res);
    expect(getSpy).toHaveBeenCalledWith(100, undefined);
  });
});
