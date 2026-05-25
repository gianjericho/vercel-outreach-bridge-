import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { addLeadToCampaign } from '../lib/instantly.ts';

const originalFetch = globalThis.fetch;
beforeEach(() => {
  globalThis.fetch = vi.fn() as any;
});
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('addLeadToCampaign', () => {
  it('POSTs to Instantly /api/v2/leads with bearer auth and lead payload', async () => {
    (globalThis.fetch as any).mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '{}',
    });
    const r = await addLeadToCampaign(
      'campaign-uuid',
      { email: 'a@b.com', first_name: 'Alice', last_name: 'Brown', company_name: 'Acme' },
      'fake-api-key',
    );
    expect(r.success).toBe(true);
    const [url, opts] = (globalThis.fetch as any).mock.calls[0];
    expect(url).toBe('https://api.instantly.ai/api/v2/leads');
    expect(opts.method).toBe('POST');
    expect(opts.headers['Authorization']).toBe('Bearer fake-api-key');
    expect(opts.headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(opts.body);
    expect(body.campaign).toBe('campaign-uuid');
    expect(body.email).toBe('a@b.com');
    expect(body.first_name).toBe('Alice');
    expect(body.last_name).toBe('Brown');
    expect(body.company_name).toBe('Acme');
  });

  it('returns {success:false, error} on non-2xx response', async () => {
    (globalThis.fetch as any).mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => 'rate limited',
    });
    const r = await addLeadToCampaign('c', { email: 'a@b.com' }, 'k');
    expect(r.success).toBe(false);
    expect(r.error).toContain('429');
    expect(r.error).toContain('rate limited');
  });

  it('throws when apiKey is empty', async () => {
    await expect(addLeadToCampaign('c', { email: 'a@b.com' }, '')).rejects.toThrow('INSTANTLY_API_KEY');
  });
});
