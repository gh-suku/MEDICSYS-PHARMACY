/**
 * Client-side Aspect-Ratio-Preserving Image Compression Algorithm for Medicsys Pharmacy.
 *
 * Compresses product and category photos before uploading to Cloudflare Worker -> Supabase Storage:
 * - Strictly preserves natural aspect ratio (zero cropping, zero stretching, zero upscaling).
 * - Preserves alpha transparency for PNG/WebP cutouts using WebP (or PNG fallback).
 * - Uses adaptive binary-search quality tuning to hit a fast storefront byte budget.
 * - Keeps tiny already-optimized images untouched if re-encoding would increase byte size.
 * - Safely minifies SVG markup without rasterizing vector graphics.
 */

export const IMAGE_COMPRESSION_PRESETS = {
  product: {
    maxDimension: 1200,
    targetMaxBytes: 350 * 1024, // 350 KB
    hardMaxBytes: 4.5 * 1024 * 1024,
    initialQuality: 0.88,
    minQuality: 0.62,
  },
  category: {
    maxDimension: 800,
    targetMaxBytes: 200 * 1024, // 200 KB
    hardMaxBytes: 4.5 * 1024 * 1024,
    initialQuality: 0.88,
    minQuality: 0.62,
  },
  prescription: {
    maxDimension: 1800,
    targetMaxBytes: 750 * 1024, // Keep handwritten Rx text crisp & readable
    hardMaxBytes: 4.5 * 1024 * 1024,
    initialQuality: 0.9,
    minQuality: 0.72,
  },
};

const SUPPORTED_RASTER_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const SUPPORTED_ALL_TYPES = new Set([...SUPPORTED_RASTER_TYPES, 'image/svg+xml']);

/**
 * Compute proportional target dimensions capped by `maxDimension` without cropping or upscaling.
 */
export function calculateProportionalDimensions(naturalWidth, naturalHeight, maxDimension = 1200) {
  const w = Number(naturalWidth);
  const h = Number(naturalHeight);
  const cap = Number(maxDimension);

  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    throw new Error('Image has invalid dimensions.');
  }
  if (!Number.isFinite(cap) || cap <= 0) {
    return { width: Math.round(w), height: Math.round(h), scale: 1, resized: false };
  }

  const longestSide = Math.max(w, h);
  if (longestSide <= cap) {
    return { width: Math.round(w), height: Math.round(h), scale: 1, resized: false };
  }

  const scale = cap / longestSide;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scale,
    resized: true,
  };
}

/**
 * Sample an RGBA pixel buffer to determine whether any pixel contains transparency.
 */
export function detectAlphaTransparency(rgbaPixels) {
  if (!rgbaPixels || typeof rgbaPixels.length !== 'number' || rgbaPixels.length < 4) {
    return false;
  }
  const pixelCount = Math.floor(rgbaPixels.length / 4);
  const step = Math.max(1, Math.floor(pixelCount / 16384));
  for (let px = 0; px < pixelCount; px += step) {
    if (rgbaPixels[px * 4 + 3] < 250) {
      return true;
    }
  }
  return false;
}

/**
 * Select the optimal output MIME type while keeping transparency intact.
 */
export function chooseOutputMimeType({ inputMimeType, hasTransparency, supportsWebp }) {
  const normalized = String(inputMimeType || '').toLowerCase();
  if (normalized === 'image/svg+xml') {
    return 'image/svg+xml';
  }
  if (supportsWebp) {
    return 'image/webp';
  }
  if (hasTransparency) {
    return 'image/png';
  }
  return 'image/jpeg';
}

/**
 * Replace the file extension to match the compressed output MIME type.
 */
export function replaceExtensionForMime(fileName, mimeType) {
  const extMap = {
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/svg+xml': 'svg',
  };
  const nextExt = extMap[String(mimeType || '').toLowerCase()] || 'webp';
  const baseName = String(fileName || 'image')
    .replace(/\.[^/.]+$/, '')
    .trim() || 'image';
  return `${baseName}.${nextExt}`;
}

/**
 * Lightly minify safe SVG text without altering vector geometry or viewBox.
 */
export function minifySvgText(svgText) {
  return String(svgText || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    if (!canvas || typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function detectCanvasWebpSupport() {
  if (typeof document === 'undefined') return false;
  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 2;
    testCanvas.height = 2;
    const blob = await canvasToBlob(testCanvas, 'image/webp', 0.8);
    return Boolean(blob && blob.type === 'image/webp');
  } catch {
    return false;
  }
}

async function loadImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fall back to HTMLImageElement loader below
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Run adaptive binary search over quality levels to pick the highest-quality output
 * that stays within `targetMaxBytes` (falling back to scaled-down dimensions if needed).
 */
async function encodeAdaptiveCanvas({
  source,
  width,
  height,
  outputMime,
  initialQuality,
  minQuality,
  targetMaxBytes,
  hardMaxBytes,
}) {
  let currentW = width;
  let currentH = height;
  let bestBlob = null;

  for (let pass = 0; pass < 3; pass += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = currentW;
    canvas.height = currentH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas context unavailable for image compression.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, currentW, currentH);
    ctx.drawImage(source, 0, 0, currentW, currentH);

    if (outputMime === 'image/png') {
      bestBlob = await canvasToBlob(canvas, outputMime);
      if (bestBlob && bestBlob.size <= hardMaxBytes) {
        return { blob: bestBlob, width: currentW, height: currentH };
      }
    } else {
      let low = minQuality;
      let high = initialQuality;
      let candidateBest = await canvasToBlob(canvas, outputMime, high);

      if (candidateBest && candidateBest.size <= targetMaxBytes) {
        return { blob: candidateBest, width: currentW, height: currentH };
      }

      let fittingBlob = null;
      for (let step = 0; step < 4; step += 1) {
        const mid = Number(((low + high) / 2).toFixed(3));
        const probe = await canvasToBlob(canvas, outputMime, mid);
        if (!probe) break;
        if (probe.size <= targetMaxBytes) {
          fittingBlob = probe;
          low = mid;
        } else {
          high = mid;
          candidateBest = probe;
        }
      }

      bestBlob = fittingBlob || candidateBest;
      if (bestBlob && bestBlob.size <= targetMaxBytes) {
        return { blob: bestBlob, width: currentW, height: currentH };
      }
      if (bestBlob && bestBlob.size <= hardMaxBytes && pass === 2) {
        return { blob: bestBlob, width: currentW, height: currentH };
      }
    }

    // Gentle proportional downscale pass only when still above targetMaxBytes
    if (Math.max(currentW, currentH) <= 480) break;
    currentW = Math.max(1, Math.round(currentW * 0.8));
    currentH = Math.max(1, Math.round(currentH * 0.8));
  }

  return { blob: bestBlob, width: currentW, height: currentH };
}

/**
 * Compress an image File prior to Admin Portal upload while strictly preserving aspect ratio.
 */
export async function compressImageForUpload(file, { preset = 'product', ...overrides } = {}) {
  if (!file || typeof file.size !== 'number') {
    throw new Error('Please choose a valid image file.');
  }

  const inputMime = String(file.type || '').toLowerCase();
  if (!SUPPORTED_ALL_TYPES.has(inputMime)) {
    throw new Error('Only JPEG, PNG, WebP, or SVG images are allowed.');
  }

  const cfg = {
    ...(IMAGE_COMPRESSION_PRESETS[preset] || IMAGE_COMPRESSION_PRESETS.product),
    ...overrides,
  };

  if (inputMime === 'image/svg+xml') {
    const rawSvg = await file.text();
    const minifiedSvg = minifySvgText(rawSvg);
    const candidateFile = new File([minifiedSvg], replaceExtensionForMime(file.name, 'image/svg+xml'), {
      type: 'image/svg+xml',
      lastModified: Date.now(),
    });
    const useMinified = candidateFile.size > 0 && candidateFile.size < file.size;
    const finalFile = useMinified ? candidateFile : file;
    return {
      file: finalFile,
      compressed: useMinified,
      originalBytes: file.size,
      compressedBytes: finalFile.size,
      savedBytes: Math.max(0, file.size - finalFile.size),
      savedPercent: file.size > 0 ? Math.round(((file.size - finalFile.size) / file.size) * 100) : 0,
      width: null,
      height: null,
      originalWidth: null,
      originalHeight: null,
      mimeType: finalFile.type,
      aspectRatio: null,
    };
  }

  const loaded = await loadImageSource(file);
  try {
    const originalWidth = loaded.width;
    const originalHeight = loaded.height;
    const dims = calculateProportionalDimensions(originalWidth, originalHeight, cfg.maxDimension);

    // Inspect transparency on a small sample canvas so PNG cutouts stay transparent
    let hasTransparency = false;
    if (inputMime === 'image/png' || inputMime === 'image/webp') {
      const sampleCanvas = document.createElement('canvas');
      const sampleScale = Math.min(1, 256 / Math.max(originalWidth, originalHeight));
      sampleCanvas.width = Math.max(1, Math.round(originalWidth * sampleScale));
      sampleCanvas.height = Math.max(1, Math.round(originalHeight * sampleScale));
      const sampleCtx = sampleCanvas.getContext('2d');
      if (sampleCtx) {
        sampleCtx.drawImage(loaded.source, 0, 0, sampleCanvas.width, sampleCanvas.height);
        const imgData = sampleCtx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
        hasTransparency = detectAlphaTransparency(imgData.data);
      }
    }

    const supportsWebp = await detectCanvasWebpSupport();
    const outputMime = chooseOutputMimeType({ inputMimeType: inputMime, hasTransparency, supportsWebp });

    const encoded = await encodeAdaptiveCanvas({
      source: loaded.source,
      width: dims.width,
      height: dims.height,
      outputMime,
      initialQuality: cfg.initialQuality,
      minQuality: cfg.minQuality,
      targetMaxBytes: cfg.targetMaxBytes,
      hardMaxBytes: cfg.hardMaxBytes,
    });

    const blob = encoded?.blob;
    const mustKeepOriginal =
      !blob ||
      (!dims.resized && file.size <= cfg.targetMaxBytes && blob.size >= file.size);

    if (mustKeepOriginal) {
      return {
        file,
        compressed: false,
        originalBytes: file.size,
        compressedBytes: file.size,
        savedBytes: 0,
        savedPercent: 0,
        width: originalWidth,
        height: originalHeight,
        originalWidth,
        originalHeight,
        mimeType: file.type,
        aspectRatio: Number((originalWidth / originalHeight).toFixed(4)),
      };
    }

    const finalMime = blob.type || outputMime;
    const outFile = new File([blob], replaceExtensionForMime(file.name, finalMime), {
      type: finalMime,
      lastModified: Date.now(),
    });

    const savedBytes = Math.max(0, file.size - outFile.size);
    const savedPercent = file.size > 0 ? Math.round((savedBytes / file.size) * 100) : 0;

    return {
      file: outFile,
      compressed: outFile.size < file.size || dims.resized,
      originalBytes: file.size,
      compressedBytes: outFile.size,
      savedBytes,
      savedPercent,
      width: encoded.width,
      height: encoded.height,
      originalWidth,
      originalHeight,
      mimeType: outFile.type,
      aspectRatio: Number((encoded.width / encoded.height).toFixed(4)),
    };
  } finally {
    loaded.cleanup();
  }
}

export function formatByteSize(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${Math.round(num / 1024)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}
