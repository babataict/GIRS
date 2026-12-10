// POST /functions/v1/documents [SR-12]
// action "request-upload": validates and returns a one-time signed upload URL (random object name)
// action "confirm-upload": downloads the object, checks size, sniffs the real type, runs the scan hook
// action "download":       owner-only, 60-second signed URL
// The bucket is private and clients have no storage policies, so this is the only way in or out.
import { authenticate } from "../_shared/auth.ts";
import { ALLOWED_MIME, BUCKET, DOC_TYPES, MAX_BYTES, sanitizeFilename, scanBytes, sha256Hex, sniffMime, type DocType } from "../_shared/files.ts";
import { isUuid } from "../_shared/filing.ts";
import { createRuntime, handlePost, TAXPAYER_ROLES, taxpayerForUser } from "../_shared/runtime.ts";

const rt = createRuntime();

Deno.serve((req) =>
  handlePost(req, rt, async ({ admin, body, reply }) => {
    const caller = await authenticate(req, admin);
    if (!caller) return reply({ error: "unauthorized" }, 401);
    if (!TAXPAYER_ROLES.includes(caller.role ?? "")) return reply({ error: "forbidden" }, 403);
    const tp = await taxpayerForUser(admin, caller.userId);
    if (!tp || tp.status !== "active") return reply({ error: "forbidden" }, 403);

    const b = (body ?? {}) as Record<string, unknown>;
    const store = admin.storage.from(BUCKET);

    if (b["action"] === "request-upload") {
      const mime = b["mime"], size = b["size"], docType = b["docType"];
      if (typeof b["filename"] !== "string" || !(ALLOWED_MIME as readonly string[]).includes(mime as string)) {
        return reply({ error: "unsupported_type", allowed: ALLOWED_MIME }, 422);
      }
      if (typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > MAX_BYTES) {
        return reply({ error: "file_too_large", maxBytes: MAX_BYTES }, 422);
      }
      if (!(DOC_TYPES as readonly string[]).includes(docType as string)) return reply({ error: "invalid_request" }, 400);
      if (docType === "paye_schedule" && mime !== "text/csv") return reply({ error: "unsupported_type" }, 422);

      const path = `${tp.id}/${crypto.randomUUID()}`; // the file name never appears in the path
      const signed = await store.createSignedUploadUrl(path);
      if (signed.error || !signed.data) return reply({ error: "server_error" }, 500);
      const { data: row, error } = await admin
        .from("documents")
        .insert({
          taxpayer_id: tp.id, doc_type: docType as DocType, storage_path: path, mime_type: mime as string,
          size_bytes: size, sha256: "pending", original_name: sanitizeFilename(b["filename"]), uploaded_by: caller.userId,
        })
        .select("id")
        .single();
      if (error) return reply({ error: "server_error" }, 500);
      return reply({ ok: true, documentId: row.id, path, token: signed.data.token });
    }

    if (!isUuid(b["documentId"])) return reply({ error: "invalid_request" }, 400);
    const { data: doc } = await admin
      .from("documents")
      .select("id, storage_path, mime_type, size_bytes, scan_status, original_name")
      .eq("id", b["documentId"])
      .eq("taxpayer_id", tp.id)
      .maybeSingle();
    if (!doc) return reply({ error: "not_found" }, 404);

    if (b["action"] === "confirm-upload") {
      if (doc.scan_status !== "pending") return reply({ error: "already_confirmed" }, 409);
      const file = await store.download(doc.storage_path);
      if (file.error || !file.data) return reply({ error: "upload_missing" }, 422);
      const bytes = new Uint8Array(await file.data.arrayBuffer());

      const reject = async (error: string) => {
        await store.remove([doc.storage_path]);
        await admin.from("documents").delete().eq("id", doc.id);
        return reply({ error }, 422);
      };
      if (bytes.length > MAX_BYTES || bytes.length !== doc.size_bytes) return reject("size_mismatch");
      if (sniffMime(bytes) !== doc.mime_type) return reject("file_type_mismatch");
      if (scanBytes(bytes) === "infected") {
        await store.remove([doc.storage_path]); // never keep a flagged file; keep the row as a record
        await admin.from("documents").update({ scan_status: "infected", confirmed_at: new Date().toISOString() }).eq("id", doc.id);
        return reply({ error: "infected_file" }, 422);
      }
      await admin.from("documents").update({ scan_status: "clean", sha256: await sha256Hex(bytes), confirmed_at: new Date().toISOString() }).eq("id", doc.id);
      return reply({ ok: true, documentId: doc.id, scanStatus: "clean" });
    }

    if (b["action"] === "download") {
      if (doc.scan_status !== "clean") return reply({ error: "not_available" }, 409);
      const url = await store.createSignedUrl(doc.storage_path, 60, { download: doc.original_name ?? true });
      if (url.error || !url.data) return reply({ error: "server_error" }, 500);
      return reply({ ok: true, url: url.data.signedUrl, expiresInSeconds: 60 });
    }

    return reply({ error: "invalid_request" }, 400);
  }),
);
