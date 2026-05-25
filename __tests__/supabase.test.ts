import { describe, it, expect, vi } from 'vitest';
import {
  getApprovedUnmessagedLeads,
  markLeadMessaged,
  updateLeadByEmail,
} from '../lib/supabase.ts';

function makeMockClient(behavior: {
  selectResult?: { data: unknown[] | null; error: Error | null };
  updateResult?: { data: unknown[] | null; error: Error | null };
}) {
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    ilike: vi.fn(() => query),
    not: vi.fn(() => query),
    limit: vi.fn(() => Promise.resolve(behavior.selectResult ?? { data: [], error: null })),
    update: vi.fn(() => query),
  };
  // For .update(...).eq(...) / .update(...).ilike(...).select() the terminal Promise comes from .select() or .eq()
  const updateChain: any = {
    eq: vi.fn(() => Promise.resolve(behavior.updateResult ?? { data: [{ id: '1' }], error: null })),
    ilike: vi.fn(() => updateChain),
    select: vi.fn(() => Promise.resolve(behavior.updateResult ?? { data: [{ id: '1' }], error: null })),
  };
  query.update = vi.fn(() => updateChain);

  return {
    from: vi.fn(() => query),
    _query: query,
    _updateChain: updateChain,
  };
}

describe('getApprovedUnmessagedLeads', () => {
  it('returns leads filtered by status, outreach_status, personal_email', async () => {
    const mock = makeMockClient({
      selectResult: {
        data: [{ id: '1', full_name: 'A', company: 'X', role: 'CEO', personal_email: 'a@x.com', project: 'Wiser' }],
        error: null,
      },
    });
    const leads = await getApprovedUnmessagedLeads(50, undefined, mock as any);
    expect(leads).toHaveLength(1);
    expect(mock.from).toHaveBeenCalledWith('leads');
    expect(mock._query.eq).toHaveBeenCalledWith('status', 'approved');
    expect(mock._query.eq).toHaveBeenCalledWith('outreach_status', "Haven't Messaged Yet");
    expect(mock._query.not).toHaveBeenCalledWith('personal_email', 'is', null);
    expect(mock._query.limit).toHaveBeenCalledWith(50);
  });

  it('applies project filter when provided', async () => {
    const mock = makeMockClient({ selectResult: { data: [], error: null } });
    await getApprovedUnmessagedLeads(10, 'Wiser', mock as any);
    expect(mock._query.eq).toHaveBeenCalledWith('project', 'Wiser');
  });

  it('throws when supabase returns an error', async () => {
    const mock = makeMockClient({ selectResult: { data: null, error: new Error('oops') } });
    await expect(getApprovedUnmessagedLeads(10, undefined, mock as any)).rejects.toThrow('oops');
  });
});

describe('markLeadMessaged', () => {
  it('updates outreach_status to Messaged for the given id', async () => {
    const mock = makeMockClient({ updateResult: { data: [{ id: 'lead-1' }], error: null } });
    await markLeadMessaged('lead-1', mock as any);
    expect(mock._query.update).toHaveBeenCalledWith({ outreach_status: 'Messaged' });
    expect(mock._updateChain.eq).toHaveBeenCalledWith('id', 'lead-1');
  });

  it('throws when supabase returns an error', async () => {
    const mock = makeMockClient({ updateResult: { data: null, error: new Error('db down') } });
    await expect(markLeadMessaged('lead-1', mock as any)).rejects.toThrow('db down');
  });
});

describe('updateLeadByEmail', () => {
  it('normalizes email (trim + lowercase) before query', async () => {
    const mock = makeMockClient({ updateResult: { data: [{ id: '1' }], error: null } });
    await updateLeadByEmail('  Bob@Example.COM ', { outreach_status: 'Messaged' }, mock as any);
    expect(mock._updateChain.ilike).toHaveBeenCalledWith('personal_email', 'bob@example.com');
  });

  it('returns matched=true when a row updated', async () => {
    const mock = makeMockClient({ updateResult: { data: [{ id: '1' }], error: null } });
    const r = await updateLeadByEmail('a@b.com', { outreach_status: 'Messaged' }, mock as any);
    expect(r.matched).toBe(true);
  });

  it('returns matched=false when no rows updated', async () => {
    const mock = makeMockClient({ updateResult: { data: [], error: null } });
    const r = await updateLeadByEmail('nobody@nowhere.com', { outreach_status: 'Messaged' }, mock as any);
    expect(r.matched).toBe(false);
  });
});
