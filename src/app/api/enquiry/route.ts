import { saveEnquiryToAdmin } from "@/lib/admin-enquiry";
import { attachFileToNotionPage, type Enquiry, saveEnquiryToNotion } from "@/lib/notion-enquiry";
import { saveEnquiryToZoho, type ZohoEnquiry } from "@/lib/zoho-enquiry";

/** Field limits; the message allows a long project brief. */
const LIMITS: Record<keyof Enquiry, number> = {
  name: 200,
  email: 254,
  phone: 40,
  company: 200,
  subject: 300,
  message: 5000,
};
const MAX_BODY_BYTES = 20_000;
/** Optional drawing upload: size cap. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Max JSON body size when a Base64-encoded drawing is included (~1.4x overhead + form fields). */
const MAX_JSON_BODY_BYTES = Math.ceil(MAX_FILE_BYTES * 1.4) + MAX_BODY_BYTES;
/** How long a submission ID is remembered to drop repeated submissions of the same enquiry. */
const DEDUPE_MS = 10 * 60 * 1000;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[+\d][\d\s()./-]*$/;
const SUBMISSION_ID = /^[\w-]{8,64}$/;

// Recent submission IDs (per server instance). A repeat of one already saved, or still being
// saved, is answered without writing a second row.
const recent = new Map<string, { at: number; pending?: Promise<void> }>();

function forget(now: number) {
  for (const [id, entry] of recent) if (now - entry.at > DEDUPE_MS) recent.delete(id);
}

/** Trims, strips control characters (keeping line breaks in the message) and caps the length. */
function clean(value: unknown, field: keyof Enquiry): string {
  if (typeof value !== "string") return "";
  const keepNewlines = field === "message";
  const stripped = value.replace(keepNewlines ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, " ");
  return stripped.trim().slice(0, LIMITS[field]);
}

function validate(body: Record<string, unknown>): { enquiry?: Enquiry; error?: string } {
  const location = typeof body.location === "string" ? body.location : typeof body.project_location === "string" ? body.project_location : "";
  const panel = typeof body.panel === "string" ? body.panel : typeof body.panel_requirements === "string" ? body.panel_requirements : "";
  const drawingObj = body.drawing && typeof body.drawing === "object" ? (body.drawing as Record<string, unknown>) : null;
  const drawingName = typeof drawingObj?.file_name === "string" ? drawingObj.file_name : "";

  const normalized: Record<string, unknown> = {
    name: body.name ?? body.full_name,
    email: body.email,
    phone: body.phone,
    company: body.company,
    subject: body.subject ?? (panel.trim() || "Website enquiry"),
    message:
      body.message ??
      [
        `Project location: ${location.trim() || "Not given"}`,
        `Panel requirement: ${panel.trim() || "Not given"}`,
        `Drawing: ${drawingName.trim() || "None"}`,
      ].join("\n"),
  };

  const enquiry = Object.fromEntries(
    (Object.keys(LIMITS) as (keyof Enquiry)[]).map((field) => [field, clean(normalized[field], field)]),
  ) as Enquiry;

  if (!enquiry.name) return { error: "Please enter your name." };
  if (!EMAIL.test(enquiry.email)) return { error: "Please enter a valid email address." };
  if (enquiry.phone && !PHONE.test(enquiry.phone)) return { error: "Please enter a valid phone number." };
  if (!enquiry.message) return { error: "Please enter your message." };
  return { enquiry };
}

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status });

/** Reads the request: JSON, or multipart form data when a drawing is attached. */
async function readBody(
  request: Request,
): Promise<{ body?: Record<string, unknown>; file?: File; error?: Response }> {
  const type = request.headers.get("content-type") ?? "";

  if (type.includes("multipart/form-data")) {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_FILE_BYTES + MAX_BODY_BYTES) {
      return { error: json(413, { ok: false, error: "The file is too large. Please keep it under 10 MB." }) };
    }
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return { error: json(400, { ok: false, error: "Invalid request." }) };
    }
    const body: Record<string, unknown> = {};
    let file: File | undefined;
    for (const [key, value] of form) {
      if (typeof value === "string") body[key] = value;
      else if (key === "drawing" && value.size > 0) file = value;
    }
    if (file) {
      if (file.size > MAX_FILE_BYTES) {
        return { error: json(413, { ok: false, error: "The file is too large. Please keep it under 10 MB." }) };
      }
    }
    return { body, file };
  }

  if (!type.includes("application/json")) return { error: json(415, { ok: false, error: "Unsupported request." }) };
  const raw = await request.text();
  if (raw.length > MAX_JSON_BODY_BYTES) {
    return { error: json(413, { ok: false, error: "The file is too large. Please keep it under 10 MB." }) };
  }
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object") throw new Error();
    if (!("drawing" in body) && raw.length > MAX_BODY_BYTES) {
      return { error: json(413, { ok: false, error: "Your message is too long." }) };
    }
    return { body };
  } catch {
    return { error: json(400, { ok: false, error: "Invalid request." }) };
  }
}

/** Saves a contact-form enquiry to the Notion enquiries database. */
export async function POST(request: Request) {
  const { body, file, error: readError } = await readBody(request);
  if (!body) return readError ?? json(400, { ok: false, error: "Invalid request." });

  const { enquiry, error } = validate(body);
  if (!enquiry) return json(422, { ok: false, error });

  const submissionId =
    typeof body.submissionId === "string"
      ? body.submissionId
      : (request.headers.get("x-submission-id") ?? "");
  if (!SUBMISSION_ID.test(submissionId)) return json(400, { ok: false, error: "Invalid request." });

  const now = Date.now();
  forget(now);
  const seen = recent.get(submissionId);
  if (seen) {
    // Same enquiry sent again (double click, retry): wait for the first save instead of adding a row.
    try {
      await seen.pending;
      return json(200, { ok: true, duplicate: true });
    } catch {
      recent.delete(submissionId);
    }
  }

  const rawLocation = typeof body.location === "string" ? body.location : typeof body.project_location === "string" ? body.project_location : "";
  const rawPanel = typeof body.panel === "string" ? body.panel : typeof body.panel_requirements === "string" ? body.panel_requirements : "";
  const location = rawLocation.trim().slice(0, 255);
  const panel = rawPanel.trim().slice(0, 255);
  const businessVerticals =
    typeof body.business_verticals === "string" && body.business_verticals.trim()
      ? body.business_verticals.trim().slice(0, 100)
      : "Synergy PUF";
  const leadSource =
    typeof body.lead_source === "string" && body.lead_source.trim()
      ? body.lead_source.trim().slice(0, 100)
      : "Website";

  let drawingBase64: string | undefined;
  let drawingName: string | undefined;
  let drawingMime: string | undefined;
  let drawingSize: number | undefined;
  let notionFile: File | undefined = file;

  if (file) {
    drawingName = file.name;
    drawingMime = file.type || "application/octet-stream";
    drawingSize = file.size;
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      drawingBase64 = buffer.toString("base64");

      // Also save locally in public/uploads if accessible (non-serverless)
      if (!process.env.VERCEL) {
        try {
          const fs = await import("node:fs/promises");
          const path = await import("node:path");
          const uploadsDir = path.resolve(process.cwd(), "public/uploads");
          await fs.mkdir(uploadsDir, { recursive: true });
          const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
          await fs.writeFile(path.join(uploadsDir, safeName), buffer);
        } catch {
          // Ignored on serverless
        }
      }
    } catch (fileErr) {
      console.warn("[enquiry] Local file write warning:", fileErr);
    }
  } else if (body.drawing !== undefined && body.drawing !== null) {
    if (typeof body.drawing !== "object") {
      return json(400, { ok: false, error: "Invalid drawing attachment." });
    }
    const d = body.drawing as Record<string, unknown>;
    const rawName = typeof d.file_name === "string" ? d.file_name.trim() : "";
    const rawMime = typeof d.mime_type === "string" ? d.mime_type.trim() : "";
    const rawBase64 = typeof d.file_base64 === "string" ? d.file_base64.trim() : "";
    const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, "");

    if (!rawName || !cleanBase64) {
      return json(400, { ok: false, error: "Invalid drawing attachment." });
    }
    const buffer = Buffer.from(cleanBase64, "base64");
    if (buffer.length === 0) {
      return json(400, { ok: false, error: "Invalid drawing attachment." });
    }
    if (buffer.length > MAX_FILE_BYTES || (typeof d.file_size === "number" && d.file_size > MAX_FILE_BYTES)) {
      return json(413, { ok: false, error: "The file is too large. Please keep it under 10 MB." });
    }

    drawingName = rawName.slice(0, 255);
    drawingMime = rawMime || "application/octet-stream";
    drawingSize = typeof d.file_size === "number" && d.file_size > 0 ? d.file_size : buffer.length;
    drawingBase64 = cleanBase64;
    notionFile = new File([buffer], drawingName, { type: drawingMime });

    if (!process.env.VERCEL) {
      try {
        const fs = await import("node:fs/promises");
        const path = await import("node:path");
        const uploadsDir = path.resolve(process.cwd(), "public/uploads");
        await fs.mkdir(uploadsDir, { recursive: true });
        const safeName = `${Date.now()}-${drawingName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        await fs.writeFile(path.join(uploadsDir, safeName), buffer);
      } catch {
        // Ignored on serverless
      }
    }
  }

  const adminPayload = {
    name: enquiry.name,
    email: enquiry.email,
    phone: enquiry.phone,
    company: enquiry.company,
    location,
    panel: panel || enquiry.subject,
    subject: panel || enquiry.subject,
    message: enquiry.message,
    drawingName,
    drawingBase64,
  };

  // Primary: save directly to Admin Panel backend database
  const adminSavePromise = saveEnquiryToAdmin(adminPayload);

  // Zoho CRM lead capture (server-only)
  const zohoPayload: ZohoEnquiry = {
    full_name: enquiry.name,
    email: enquiry.email,
    phone: enquiry.phone,
    company: enquiry.company,
    project_location: location,
    panel_requirements: panel || enquiry.subject,
    business_verticals: businessVerticals,
    lead_source: leadSource,
    ...(drawingName && drawingBase64
      ? {
          drawing: {
            file_name: drawingName,
            mime_type: drawingMime || "application/octet-stream",
            file_size: drawingSize ?? 0,
            file_base64: drawingBase64,
          },
        }
      : {}),
  };

  const zohoPromise = saveEnquiryToZoho(zohoPayload).catch((err) => {
    console.error("[enquiry] Zoho CRM lead capture failed:", err instanceof Error ? err.message : err);
  });

  // Secondary: Notion database (if configured)
  const notionPromise = saveEnquiryToNotion(enquiry)
    .then(async (pageId) => {
      if (!notionFile) return;
      await attachFileToNotionPage(pageId, notionFile).catch((err) => {
        console.error("[enquiry] Drawing upload failed to Notion:", err);
      });
    })
    .catch((err) => {
      console.warn("[enquiry] Notion save skipped or failed:", err instanceof Error ? err.message : err);
    });

  recent.set(submissionId, { at: now, pending: adminSavePromise });

  try {
    await Promise.all([adminSavePromise, zohoPromise]);
    recent.set(submissionId, { at: now });
    return json(200, { ok: true });
  } catch (adminErr) {
    console.error("[enquiry] Admin panel save failed:", adminErr instanceof Error ? adminErr.message : adminErr);
    // Fallback: If Notion succeeded, still return ok
    try {
      await Promise.all([notionPromise, zohoPromise]);
      recent.set(submissionId, { at: now });
      return json(200, { ok: true });
    } catch {
      recent.delete(submissionId);
      return json(502, { ok: false, error: "We couldn't send your enquiry right now. Please try again." });
    }
  }
}
