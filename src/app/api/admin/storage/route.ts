import { NextResponse } from "next/server";
import { authorizeAdminApi } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

const ALLOWED_BUCKETS = new Set(["avatars", "kisan-photos", "kyc-documents", "delivery-proofs"]);
const ALLOWED_MIME_TYPES = new Set(["image/webp", "image/jpeg", "image/jpg", "image/png"]);

function extractStoragePath(publicUrl: string, bucketName: string): string | null {
  if (!publicUrl) return null;
  try {
    const parsed = new URL(publicUrl.trim());
    const marker = `/storage/v1/object/public/${bucketName}/`;
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(parsed.pathname.slice(idx + marker.length));
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const auth = await authorizeAdminApi(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const rawBucket = String(formData.get("bucketName") || "avatars").trim();
    const bucketName = ALLOWED_BUCKETS.has(rawBucket) ? rawBucket : "avatars";
    const folderPath = String(formData.get("folderPath") || "admin-avatars")
      .replace(/^\/+|\/+$/g, "")
      .replace(/[^a-zA-Z0-9/_-]/g, "_");
    const oldImageUrl = String(formData.get("oldImageUrl") || "").trim();

    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return NextResponse.json({ error: "Valid image file is required" }, { status: 400 });
    }
    const mime = String(file.type || "").toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mime)) {
      return NextResponse.json({ error: "Only WebP, JPEG, or PNG images allowed" }, { status: 400 });
    }
    if (file.size <= 0 || file.size > 1024 * 1024) {
      return NextResponse.json({ error: "Image must be under 1 MB" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: buckets } = await supabase.storage.listBuckets();
    if (!buckets?.some((b) => b.name === bucketName)) {
      await supabase.storage.createBucket(bucketName, {
        public: true,
        fileSizeLimit: 2 * 1024 * 1024,
      });
    }

    const ext = mime === "image/webp" ? "webp" : mime === "image/png" ? "png" : "jpg";
    const randomId = `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    const filePath = `${folderPath}/${Date.now()}_${randomId}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadErr } = await supabase.storage
      .from(bucketName)
      .upload(filePath, buffer, {
        contentType: mime === "image/jpg" ? "image/jpeg" : mime,
        cacheControl: "31536000",
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: `Storage upload failed: ${uploadErr.message}` },
        { status: 500 }
      );
    }

    const { data: pubData } = supabase.storage.from(bucketName).getPublicUrl(filePath);

    if (oldImageUrl) {
      const oldPath = extractStoragePath(oldImageUrl, bucketName);
      if (oldPath && oldPath !== filePath) {
        await supabase.storage.from(bucketName).remove([oldPath]).catch(() => {});
      }
    }

    return NextResponse.json({
      ok: true,
      bucketName,
      filePath,
      publicUrl: pubData?.publicUrl || "",
      sizeBytes: buffer.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 }
    );
  }
}
