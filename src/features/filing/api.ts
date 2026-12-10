import { callFunction } from "@/lib/functions";
import { getSupabase } from "@/lib/supabase";
import { ALLOWED_MIME, MAX_BYTES, type DocType } from "../../../supabase/functions/_shared/files.ts";
import type { ReturnInput } from "../../../supabase/functions/_shared/filing.ts";

export type SavedReturn = { id: string; status: string; ack_number: string | null; estimated_kobo: number | null; estimate_is_template: boolean };

export const fileReturn = (action: "save" | "submit", input: Omit<ReturnInput, "details"> & { details: ReturnInput["details"] }) =>
  callFunction<{ return: SavedReturn }>("file-return", { action, ...input });

export type UploadResult = { ok: true; documentId: string } | { ok: false; error: string };

/** request-upload -> signed upload -> confirm-upload (type sniffing and scan happen server-side). */
export async function uploadDocument(file: File, docType: DocType): Promise<UploadResult> {
  if (!(ALLOWED_MIME as readonly string[]).includes(file.type)) return { ok: false, error: "unsupported_type" };
  if (file.size < 1 || file.size > MAX_BYTES) return { ok: false, error: "file_too_large" };

  const req = await callFunction<{ documentId: string; path: string; token: string }>("documents", {
    action: "request-upload", filename: file.name, mime: file.type, size: file.size, docType,
  });
  if (!req.ok) return { ok: false, error: req.error };

  const put = await getSupabase().storage.from("taxpayer-documents").uploadToSignedUrl(req.path, req.token, file, { contentType: file.type });
  if (put.error) return { ok: false, error: "upload_failed" };

  const confirm = await callFunction<{ scanStatus: string }>("documents", { action: "confirm-upload", documentId: req.documentId });
  return confirm.ok ? { ok: true, documentId: req.documentId } : { ok: false, error: confirm.error };
}

export async function documentDownloadUrl(documentId: string) {
  const r = await callFunction<{ url: string }>("documents", { action: "download", documentId });
  return r.ok ? r.url : null;
}

const MESSAGES: Record<string, string> = {
  unsupported_type: "Only PDF, JPG, PNG and CSV files are accepted.",
  file_too_large: "Files must be 5MB or smaller.",
  file_type_mismatch: "The file's contents do not match its type.",
  size_mismatch: "The upload was incomplete. Please try again.",
  infected_file: "This file was flagged as unsafe and was removed.",
  upload_failed: "The upload failed. Please try again.",
  already_filed: "A return for this tax type and period has already been submitted.",
  return_not_editable: "This return has already been submitted and cannot be changed.",
  account_not_active: "Your account is not active yet.",
  schedule_invalid: "The PAYE schedule has errors.",
  network: "We could not reach the server. Check your connection.",
};
export const filingMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";
