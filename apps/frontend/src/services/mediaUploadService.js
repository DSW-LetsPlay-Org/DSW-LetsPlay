import { apiFetch } from "./apiConfig.js";

const OPTIMIZATION_THRESHOLD_BYTES = 512 * 1024;
const MAX_IMAGE_DIMENSION = 1920;
const OPTIMIZED_QUALITY = 0.85;

export const DEFAULT_MEDIA_LIMITS = {
    maxFileBytes: 5 * 1024 * 1024,
    maxPostImages: 3,
    maxStorageBytes: 250 * 1024 * 1024,
    usedStorageBytes: 0,
    availableStorageBytes: 250 * 1024 * 1024,
    maxUploadsPerMinute: 15,
    allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "image/gif"],
};

/**
 * Fetches current infrastructure media upload limits and storage availability.
 *
 * @param {{ signal?: AbortSignal }} [options] - Optional request options.
 * @returns {Promise<typeof DEFAULT_MEDIA_LIMITS>} Effective media limits.
 */
export async function fetchMediaLimits(options = {}) {
    try {
        const response = await apiFetch("/api/uploads/limits", {
            method: "GET",
            signal: options.signal,
        });
        if (!response.ok) {
            return { ...DEFAULT_MEDIA_LIMITS };
        }
        const payload = await response.json();
        return {
            ...DEFAULT_MEDIA_LIMITS,
            ...payload,
        };
    } catch (error) {
        if (error?.name === "AbortError") {
            throw error;
        }
        return { ...DEFAULT_MEDIA_LIMITS };
    }
}

/**
 * Optimizes large static images (PNG, JPEG, WEBP) before upload to save bandwidth
 * and free-tier storage (NFR-REN-004). Preserves GIF animations and falls back to
 * the original file whenever optimization is unavailable or not smaller.
 *
 * @param {File} file - Selected image file.
 * @param {{ maxDimension?: number, quality?: number }} [options] - Optimization options.
 * @returns {Promise<File>} Optimized file or the original file.
 */
export async function optimizeImageForUpload(file, options = {}) {
    if (
        !(file instanceof File)
        || file.type === "image/gif"
        || file.size <= OPTIMIZATION_THRESHOLD_BYTES
        || typeof createImageBitmap !== "function"
        || typeof document === "undefined"
    ) {
        return file;
    }

    const maxDimension = options.maxDimension ?? MAX_IMAGE_DIMENSION;
    const quality = options.quality ?? OPTIMIZED_QUALITY;
    let bitmap = null;

    try {
        bitmap = await createImageBitmap(file);
        const largestSide = Math.max(bitmap.width, bitmap.height);
        const scale = largestSide > maxDimension ? maxDimension / largestSide : 1;
        const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
        const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const context = canvas.getContext("2d");
        if (!context) {
            return file;
        }
        context.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

        const targetMime = file.type === "image/png" ? "image/webp" : file.type;
        const blob = await new Promise((resolve) => {
            canvas.toBlob(resolve, targetMime, quality);
        });
        if (!blob || blob.size === 0 || blob.size >= file.size) {
            return file;
        }

        const ext = targetMime === "image/webp" ? "webp" : "jpg";
        const baseName = file.name.replace(/\.[^.]+$/, "");
        return new File([blob], `${baseName}.${ext}`, {
            type: targetMime,
            lastModified: file.lastModified,
        });
    } catch {
        return file;
    } finally {
        bitmap?.close?.();
    }
}

/**
 * Maps an upload error code or HTTP status to an i18n translation key.
 *
 * @param {Error & { code?: string, status?: number }} error - Thrown upload error.
 * @param {string} fallbackKey - Default translation key when unmapped.
 * @returns {string} Translation key for the user-facing error message.
 */
export function resolveUploadErrorKey(error, fallbackKey = "createPost.errors.submit") {
    if (error?.code === "FILE_TOO_LARGE" || error?.status === 413) {
        return "createPost.errors.fileTooLarge";
    }
    if (error?.code === "UPLOAD_RATE_LIMITED" || error?.status === 429) {
        return "createPost.errors.rateLimited";
    }
    if (error?.code === "STORAGE_QUOTA_EXCEEDED" || error?.status === 507) {
        return "createPost.errors.storageFull";
    }
    return fallbackKey;
}
