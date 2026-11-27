import { createHash } from "node:crypto";
import { getSupabase, isUsingServiceRoleKey } from "./supabase";

export const EXAM_ASSETS_BUCKET = "exam-assets";

export function extToMime(ext: string): string {
  const clean = ext.toLowerCase().replace(/^\./, "");
  if (clean === "jpg" || clean === "jpeg") return "image/jpeg";
  if (clean === "png") return "image/png";
  if (clean === "gif") return "image/gif";
  if (clean === "webp") return "image/webp";
  if (clean === "bmp") return "image/bmp";
  return "application/octet-stream";
}

export function toDataUri(bytes: Uint8Array, ext: string): string {
  const mime = extToMime(ext);
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

/**
 * Uploads an extracted exam figure to Supabase Storage bucket `exam-assets`
 * deduplicated by SHA-256 content hash (`figures/<sha256_24>.<ext>`).
 * Gracefully falls back to a Base64 Data URI when offline, in unit tests,
 * or when Supabase Storage is unavailable.
 */
export async function storeExamImageAsset(
  bytes: Uint8Array,
  ext: string
): Promise<string> {
  const supabase = getSupabase();
  if (!supabase || !isUsingServiceRoleKey()) {
    return toDataUri(bytes, ext);
  }

  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 24);
  const objectPath = `figures/${hash}.${ext}`;
  const contentType = extToMime(ext);

  try {
    const { error } = await supabase.storage
      .from(EXAM_ASSETS_BUCKET)
      .upload(objectPath, bytes, {
        contentType,
        upsert: true,
        cacheControl: "31536000",
      });

    if (!error) {
      const { data } = supabase.storage.from(EXAM_ASSETS_BUCKET).getPublicUrl(objectPath);
      if (data?.publicUrl) {
        return data.publicUrl;
      }
    }
  } catch {
    // Fallback cleanly to inline Base64 Data URI
  }

  return toDataUri(bytes, ext);
}
