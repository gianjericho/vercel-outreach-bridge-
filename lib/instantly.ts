// Instantly v2 REST API client. Only call we need: add a lead to a campaign.
// Field names verified against https://developer.instantly.ai/api/v2/lead
// (2026-05 snapshot). If Instantly changes the schema, update body shape below.

const INSTANTLY_API_BASE = 'https://api.instantly.ai/api/v2';

export interface LeadPayload {
  email: string;
  first_name?: string;
  last_name?: string;
  company_name?: string;
}

export async function addLeadToCampaign(
  campaignId: string,
  lead: LeadPayload,
  apiKey: string = process.env.INSTANTLY_API_KEY ?? '',
): Promise<{ success: boolean; error?: string }> {
  if (!apiKey) {
    throw new Error('INSTANTLY_API_KEY must be set');
  }

  const resp = await fetch(`${INSTANTLY_API_BASE}/leads`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      campaign: campaignId,
      email: lead.email,
      first_name: lead.first_name,
      last_name: lead.last_name,
      company_name: lead.company_name,
    }),
  });

  if (!resp.ok) {
    const body = await resp.text();
    return { success: false, error: `Instantly ${resp.status}: ${body}` };
  }
  return { success: true };
}
