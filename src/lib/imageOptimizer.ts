"use client";

/**
 * Client-side HTML5 Canvas image optimization & Supabase Storage upload helper
 * for the Me-Kisan Admin Portal (staff ID avatars and verification media).
 */

export type ImageOptimizationCategory =
  | "product"
  | "avatar"
  | "delivery_proof"
  | "kyc_doc";

export const IMAGE_COMPRESSION_TARGETS: Record<
  ImageOptimizationCategory,
  { maxDimension: number; initialQuality: number; maxBytes: number; minQuality: number }
> = {
  product: { maxDimension: 800, initialQuality: 0.75, maxBytes: 100 * 1024, minQuality: 0.35 },
  avatar: { maxDimension: 800, initialQuality: 0.75, maxBytes: 100 * 1024, minQuality: 0.35 },
  delivery_proof: { maxDimension: 1024, initialQuality: 0.8, maxBytes: 150 * 1024, minQuality: 0.42 },
  kyc_doc: { maxDimension: 1024, initialQuality: 0.8, maxBytes: 150 * 1024, minQuality: 0.42 },
};

const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;

export function validateImageFile(file: File | null | undefined): void {
  if (!file || typeof file !== "object") {
    throw new Error("No file selected. Please choose a valid image.");
  }
  const mime = String(file.type || "").toLowerCase();
  if (mime === "image/svg+xml" || (mime && !mime.startsWith("image/"))) {
    throw new Error("Invalid file type. Only JPG, PNG, or WebP photos are allowed.");
  }
  if (!mime && !ALLOWED_IMAGE_EXT_RE.test(String(file.name || ""))) {
    throw new Error("Unsupported file format. Only image files are allowed.");
  }
  if (file.size <= 0) {
    throw new Error("Selected image file is empty.");
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new Error("Image file is too large (max 25 MB input).");
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

async function supportsWebp(): Promise<boolean> {
  if (typeof document === "undefined") return false;
  const c = document.createElement("canvas");
  c.width = 2;
  c.height = 2;
  const b = await canvasToBlob(c, "image/webp", 0.75);
  return Boolean(b && b.type === "image/webp");
}

async function decodeImage(file: File) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => {
          try {
            bitmap.close();
          } catch {}
        },
      };
    } catch {}
  }
  return new Promise<{
    width: number;
    height: number;
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
    cleanup: () => void;
  }>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Invalid or unreadable image file."));
    };
    img.src = objectUrl;
  });
}

export async function compressAndOptimizeImage(
  file: File,
  category: ImageOptimizationCategory = "avatar"
) {
  validateImageFile(file);
  const target = IMAGE_COMPRESSION_TARGETS[category] || IMAGE_COMPRESSION_TARGETS.avatar;
  const useWebp = await supportsWebp();
  const contentType: "image/webp" | "image/jpeg" = useWebp ? "image/webp" : "image/jpeg";
  const extension: "webp" | "jpg" = useWebp ? "webp" : "jpg";

  const src = await decodeImage(file);
  try {
    const ratio = Math.min(1, target.maxDimension / Math.max(src.width, src.height));
    const baseW = Math.max(1, Math.round(src.width * ratio));
    const baseH = Math.max(1, Math.round(src.height * ratio));
    const qualitySteps = [
      target.initialQuality,
      Math.max(target.minQuality, target.initialQuality - 0.12),
      Math.max(target.minQuality, target.initialQuality - 0.24),
      target.minQuality,
    ];
    const scaleSteps = [1, 0.82, 0.66];

    let bestBlob: Blob | null = null;
    for (const scale of scaleSteps) {
      const w = Math.max(120, Math.round(baseW * scale));
      const h = Math.max(120, Math.round(baseH * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      if (!useWebp) {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, w, h);
      }
      src.draw(ctx, w, h);

      for (const q of qualitySteps) {
        const candidate = await canvasToBlob(canvas, contentType, q);
        if (!candidate) continue;
        if (!bestBlob || candidate.size < bestBlob.size) bestBlob = candidate;
        if (candidate.size <= target.maxBytes) {
          bestBlob = candidate;
          break;
        }
      }
      if (bestBlob && bestBlob.size <= target.maxBytes) break;
    }

    if (!bestBlob) throw new Error("Failed to compress image.");
    const baseName = String(file.name || "avatar").replace(/\.[^.]+$/, "") || "avatar";
    return {
      file: new File([bestBlob], `${baseName}.${extension}`, {
        type: contentType,
        lastModified: Date.now(),
      }),
      contentType,
      extension,
      sizeBytes: bestBlob.size,
      originalBytes: file.size,
    };
  } finally {
    src.cleanup();
  }
}

export async function uploadOptimizedImage({
  file,
  bucketName = "avatars",
  folderPath,
  category = "avatar",
  oldImageUrl,
  timeoutMs = 20000,
}: {
  file: File;
  bucketName?: string;
  folderPath: string;
  category?: ImageOptimizationCategory;
  oldImageUrl?: string | null;
  timeoutMs?: number;
}): Promise<{ publicUrl: string; sizeBytes: number; contentType: string }> {
  const compressed = await compressAndOptimizeImage(file, category);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const formData = new FormData();
    formData.append("file", compressed.file);
    formData.append("bucketName", bucketName);
    formData.append("folderPath", folderPath);
    if (oldImageUrl) formData.append("oldImageUrl", oldImageUrl);

    const res = await fetch("/api/admin/storage", {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as {
      publicUrl?: string;
      error?: string;
    };
    if (!res.ok || !json.publicUrl) {
      throw new Error(json.error || `Upload failed (${res.status}). Please retry.`);
    }
    return {
      publicUrl: json.publicUrl,
      sizeBytes: compressed.sizeBytes,
      contentType: compressed.contentType,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Upload timed out. Please check your connection and retry.");
    }
    throw err instanceof Error ? err : new Error("Upload failed. Please retry.");
  } finally {
    window.clearTimeout(timer);
  }
}
