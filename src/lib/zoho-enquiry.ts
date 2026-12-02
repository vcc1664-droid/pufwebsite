// Server-only: sends website enquiries to Zoho CRM lead capture function.

export interface ZohoDrawing {
  file_name: string;
  mime_type: string;
  file_size: number;
  file_base64: string;
}

export interface ZohoEnquiry {
  full_name: string;
  email: string;
  phone: string;
  company: string;
  project_location: string;
  panel_requirements: string;
  business_verticals: string;
  lead_source: string;
  drawing?: ZohoDrawing;
}

const REQUEST_TIMEOUT_MS = 15000;

export async function saveEnquiryToZoho(enquiry: ZohoEnquiry): Promise<unknown> {
  const rawUrl = process.env.ZOHO_CRM_LEADS_URL?.trim();
  const apiKey = process.env.ZOHO_CRM_API_KEY?.trim();

  if (!rawUrl || !apiKey) {
    return null;
  }

  const url = new URL(rawUrl);
  if (!url.searchParams.has("auth_type")) url.searchParams.set("auth_type", "apikey");
  if (!url.searchParams.has("zapikey")) url.searchParams.set("zapikey", apiKey);

  const response = await fetch(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(enquiry),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Zoho CRM responded ${response.status}: ${text || response.statusText}`);
  }

  return response.json().catch(() => ({}));
}

