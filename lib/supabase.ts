import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { LeadUpdate } from './events.ts';

export interface Lead {
  id: string;
  full_name: string;
  company: string;
  role: string | null;
  personal_email: string | null;
  project: string | null;
}

let cached: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');
  }
  cached = createClient(url, key, { auth: { persistSession: false } });
  return cached;
}

export async function getApprovedUnmessagedLeads(
  limit: number,
  project?: string,
  client: SupabaseClient = getClient(),
): Promise<Lead[]> {
  let q = client
    .from('leads')
    .select('id, full_name, company, role, personal_email, project')
    .eq('status', 'approved')
    .eq('outreach_status', "Haven't Messaged Yet")
    .not('personal_email', 'is', null);
  if (project) q = q.eq('project', project);
  const { data, error } = (await q.limit(limit)) as { data: Lead[] | null; error: Error | null };
  if (error) throw error;
  return data ?? [];
}

export async function markLeadMessaged(
  leadId: string,
  client: SupabaseClient = getClient(),
): Promise<void> {
  const { error } = await client
    .from('leads')
    .update({ outreach_status: 'Messaged' })
    .eq('id', leadId);
  if (error) throw error;
}

export async function updateLeadByEmail(
  email: string,
  update: LeadUpdate,
  client: SupabaseClient = getClient(),
): Promise<{ matched: boolean }> {
  const normalized = email.trim().toLowerCase();
  const { data, error } = await client
    .from('leads')
    .update(update)
    .ilike('personal_email', normalized)
    .select('id');
  if (error) throw error;
  return { matched: (data?.length ?? 0) > 0 };
}
