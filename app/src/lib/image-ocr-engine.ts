/**
 * High-Accuracy Client-Side Image OCR Engine modeled directly after:
 * `benchflow-ai/skillsbench/tasks/jpg-ocr-stat/environment/skills/image-ocr/SKILL.md`
 *
 * Key capabilities:
 * - Zero raw images ever sent to the LLM (huge token savings + privacy)
 * - Canvas preprocessing pipeline: 2x upscale (<1200px), grayscale luminance,
 *   percentile autocontrast, 3x3 sharpening, dark-background auto-invert, and Otsu thresholding
 * - Multi-pass Tesseract.js (`ind+eng`) with PSM.AUTO (3) + fallback PSM.SINGLE_BLOCK (6)
 * - Structured JSON output matching the image-ocr SKILL.md schema + clean Markdown formatter
 */

export type OcrConfidenceLevel = "high" | "medium" | "low";

export interface ImageOcrMetadata {
  language_detected: string;
  text_regions: number;
  has_tables: boolean;
  has_handwriting: boolean;
  preprocessing_applied: string[];
  passes_run: number;
}

export interface ImageOcrResult {
  success: boolean;
  filename: string;
  extracted_text: string;
  markdown: string;
  confidence: OcrConfidenceLevel;
  average_confidence: number;
  metadata: ImageOcrMetadata;
  warnings: string[];
}

export const SUPPORTED_IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".bmp"] as const;
export const MAX_OCR_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB per image-ocr SKILL.md

export interface ImageQualityAnalysis {
  meanLuminance: number;
  isDarkBackground: boolean;
  lowContrast: boolean;
  p02: number;
  p98: number;
}

/** Pure luminance & histogram analysis (unit-testable in Node & Browser) */
export function analyzeImageLuminance(rgba: Uint8ClampedArray): ImageQualityAnalysis {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount === 0) {
    return { meanLuminance: 128, isDarkBackground: false, lowContrast: false, p02: 0, p98: 255 };
  }

  const hist = new Uint32Array(256);
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const lum = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
    hist[lum]++;
    sum += lum;
  }

  const p02Target = Math.floor(pixelCount * 0.02);
  const p98Target = Math.floor(pixelCount * 0.98);
  let acc = 0;
  let p02 = 0;
  let p98 = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= p02Target && p02 === 0 && v > 0) p02 = v;
    if (acc >= p98Target) {
      p98 = v;
      break;
    }
  }

  const meanLuminance = sum / pixelCount;
  return {
    meanLuminance,
    isDarkBackground: meanLuminance < 110,
    lowContrast: p98 - p02 < 90,
    p02,
    p98,
  };
}

/** Computes Otsu's optimal binary threshold from a 256-bin grayscale histogram */
export function computeOtsuThreshold(grayPixels: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < grayPixels.length; i++) hist[grayPixels[i]]++;
  const total = grayPixels.length || 1;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestT = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      bestT = t;
    }
  }
  return bestT;
}

/**
 * Pure RGBA preprocessing: Grayscale -> Autocontrast -> Optional Invert -> 3x3 Sharpen -> Optional Threshold.
 * Directly implements the preprocessing strategies from `image-ocr/SKILL.md`.
 */
export function preprocessRgbaForOcr(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: { invert?: boolean; sharpen?: boolean; otsuThreshold?: boolean } = {}
): Uint8ClampedArray {
  const analysis = analyzeImageLuminance(rgba);
  const pixelCount = width * height;
  const gray = new Uint8Array(pixelCount);
  const span = Math.max(1, analysis.p98 - analysis.p02);

  for (let i = 0; i < pixelCount; i++) {
    const off = i * 4;
    let lum = 0.299 * rgba[off] + 0.587 * rgba[off + 1] + 0.114 * rgba[off + 2];
    // Autocontrast stretch (2%..98%)
    lum = ((lum - analysis.p02) / span) * 255;
    lum = Math.max(0, Math.min(255, Math.round(lum)));
    if (options.invert) lum = 255 - lum;
    gray[i] = lum;
  }

  let processed: Uint8Array = gray;

  // Mild 3x3 unsharp sharpening kernel for crisp character strokes
  if (options.sharpen !== false && width >= 3 && height >= 3) {
    const sharp = new Uint8Array(pixelCount);
    sharp.set(gray);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        const val =
          5 * gray[idx] -
          gray[idx - 1] -
          gray[idx + 1] -
          gray[idx - width] -
          gray[idx + width];
        sharp[idx] = Math.max(0, Math.min(255, val));
      }
    }
    processed = sharp;
  }

  if (options.otsuThreshold) {
    const thr = computeOtsuThreshold(processed);
    const bin = new Uint8Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
      bin[i] = processed[i] > thr ? 255 : 0;
    }
    processed = bin;
  }

  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < pixelCount; i++) {
    const v = processed[i];
    const off = i * 4;
    out[off] = v;
    out[off + 1] = v;
    out[off + 2] = v;
    out[off + 3] = 255;
  }
  return out;
}

export function classifyOcrConfidence(avgConf: number): OcrConfidenceLevel {
  if (avgConf >= 80) return "high";
  if (avgConf >= 50) return "medium";
  return "low";
}

/** Detects rough language & table cues and converts raw OCR text into clean Markdown */
export function formatOcrTextToMarkdown(
  filename: string,
  extractedText: string,
  avgConfidence: number
): { markdown: string; hasTables: boolean; languageDetected: string } {
  const cleanLines = extractedText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l, idx, arr) => l.length > 0 || (idx > 0 && arr[idx - 1].length > 0));

  const joined = cleanLines.join("\n").trim();
  const hasTables =
    cleanLines.filter((l) => /\s{2,}|\t|\|/.test(l) && /\d/.test(l)).length >= 3;

  const idWords = (joined.match(/\b(dan|yang|untuk|dengan|dari|pada|jadwal|jam|hari|belajar|kelas|materi|bab|soal|tugas)\b/gi) ?? []).length;
  const enWords = (joined.match(/\b(the|and|for|with|from|schedule|study|learn|chapter|module|week|hours|notes)\b/gi) ?? []).length;
  const languageDetected = idWords >= enWords && idWords > 0 ? "id" : "en";

  const title = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "OCR Image";
  const confLabel = classifyOcrConfidence(avgConfidence);
  const markdown = [
    `# OCR: ${title}`,
    `> Extracted locally via Tesseract OCR (${confLabel} confidence, ${Math.round(avgConfidence)}%)`,
    "",
    joined,
  ]
    .join("\n")
    .trim();

  return { markdown, hasTables, languageDetected };
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Gagal membaca file gambar."));
    };
    img.src = url;
  });
}

function renderPreprocessedCanvas(
  img: HTMLImageElement,
  options: { upscale: boolean; invert?: boolean; sharpen?: boolean; otsuThreshold?: boolean }
): HTMLCanvasElement {
  const scale = options.upscale && img.naturalWidth < 1200 ? Math.min(2, Math.ceil(1400 / Math.max(1, img.naturalWidth))) : 1;
  const maxDim = 2400;
  let w = Math.round(img.naturalWidth * scale);
  let h = Math.round(img.naturalHeight * scale);
  if (w > maxDim || h > maxDim) {
    const ratio = maxDim / Math.max(w, h);
    w = Math.round(w * ratio);
    h = Math.round(h * ratio);
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const processed = preprocessRgbaForOcr(imgData.data, canvas.width, canvas.height, {
    invert: options.invert,
    sharpen: options.sharpen,
    otsuThreshold: options.otsuThreshold,
  });
  ctx.putImageData(new ImageData(new Uint8ClampedArray(processed), canvas.width, canvas.height), 0, 0);
  return canvas;
}

/**
 * Runs multi-pass browser Tesseract OCR (`ind+eng`) with image preprocessing.
 * Returns the exact `image-ocr/SKILL.md` JSON schema + Markdown text.
 */
export async function runImageOcrExtraction(
  file: File,
  onProgress?: (pct: number, stage: string) => void
): Promise<ImageOcrResult> {
  const warnings: string[] = [];

  if (file.size > MAX_OCR_IMAGE_BYTES) {
    return {
      success: false,
      filename: file.name,
      extracted_text: "",
      markdown: "",
      confidence: "low",
      average_confidence: 0,
      metadata: {
        language_detected: "id",
        text_regions: 0,
        has_tables: false,
        has_handwriting: false,
        preprocessing_applied: [],
        passes_run: 0,
      },
      warnings: ["Ukuran gambar melebihi batas 5MB (sesuai standar image-ocr). Kompres gambar terlebih dahulu."],
    };
  }

  onProgress?.(8, "preprocessing");
  const img = await loadImageElement(file);

  // Quick luminance inspection on original image
  const probeCanvas = document.createElement("canvas");
  probeCanvas.width = Math.min(400, Math.max(1, img.naturalWidth));
  probeCanvas.height = Math.min(400, Math.max(1, img.naturalHeight));
  const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });
  let analysis: ImageQualityAnalysis = {
    meanLuminance: 180,
    isDarkBackground: false,
    lowContrast: false,
    p02: 0,
    p98: 255,
  };
  if (probeCtx) {
    probeCtx.drawImage(img, 0, 0, probeCanvas.width, probeCanvas.height);
    analysis = analyzeImageLuminance(
      probeCtx.getImageData(0, 0, probeCanvas.width, probeCanvas.height).data
    );
  }

  if (img.naturalWidth < 600) {
    warnings.push("Resolusi gambar rendah (<600px) — ditingkatkan otomatis 2× untuk akurasi OCR.");
  }
  if (analysis.lowContrast) {
    warnings.push("Kontras gambar rendah — autocontrast & penajaman otomatis diterapkan.");
  }

  const preprocessingApplied = ["grayscale", "autocontrast", "sharpen"];
  if (img.naturalWidth < 1200) preprocessingApplied.push("upscale_2x");
  if (analysis.isDarkBackground) preprocessingApplied.push("dark_bg_auto_invert");

  const pass1Canvas = renderPreprocessedCanvas(img, {
    upscale: true,
    invert: analysis.isDarkBackground,
    sharpen: true,
  });

  onProgress?.(22, "loading_ocr");
  const { createWorker, PSM } = await import("tesseract.js");
  const worker = await createWorker(["ind", "eng"], 1, {
    logger: (m: { status?: string; progress?: number }) => {
      if (m.status === "recognizing text" && typeof m.progress === "number") {
        onProgress?.(Math.min(82, 28 + Math.round(m.progress * 52)), "recognizing");
      }
    },
  });

  let passesRun = 1;
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      user_defined_dpi: "300",
      preserve_interword_spaces: "1",
    });

    const p1 = await worker.recognize(pass1Canvas);
    let bestText = (p1.data.text || "").trim();
    let bestConf = Number.isFinite(p1.data.confidence) ? p1.data.confidence : 0;
    let bestBlocks = Array.isArray(p1.data.blocks) ? p1.data.blocks.length : 1;

    // Multi-pass fallback strategy (per image-ocr SKILL.md):
    // If Pass 1 confidence < 72% or very little text extracted, run Pass 2 with Otsu thresholding + PSM 6
    if (bestConf < 72 || bestText.length < 25) {
      passesRun = 2;
      onProgress?.(84, "multi_pass");
      preprocessingApplied.push("otsu_threshold_psm6");

      const pass2Canvas = renderPreprocessedCanvas(img, {
        upscale: true,
        invert: analysis.isDarkBackground,
        sharpen: true,
        otsuThreshold: true,
      });

      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        user_defined_dpi: "300",
        preserve_interword_spaces: "1",
      });

      const p2 = await worker.recognize(pass2Canvas);
      const p2Text = (p2.data.text || "").trim();
      const p2Conf = Number.isFinite(p2.data.confidence) ? p2.data.confidence : 0;
      const p2Blocks = Array.isArray(p2.data.blocks) ? p2.data.blocks.length : 1;

      const score1 = bestConf * Math.log2(bestText.length + 2);
      const score2 = p2Conf * Math.log2(p2Text.length + 2);
      if (p2Text.length > 0 && score2 > score1) {
        bestText = p2Text;
        bestConf = p2Conf;
        bestBlocks = p2Blocks;
      }
    }

    const confidence = classifyOcrConfidence(bestConf);
    if (confidence === "low") {
      warnings.push(`Akurasi OCR rendah (${bestConf.toFixed(1)}%). Pertimbangkan gambar lebih tajam atau teks tercetak.`);
    }
    if (!bestText) {
      warnings.push("Tidak ada teks yang terdeteksi pada gambar ini.");
    }

    const { markdown, hasTables, languageDetected } = formatOcrTextToMarkdown(
      file.name,
      bestText,
      bestConf
    );

    onProgress?.(100, "done");

    return {
      success: bestText.length > 0,
      filename: file.name,
      extracted_text: bestText,
      markdown,
      confidence,
      average_confidence: Math.round(bestConf * 10) / 10,
      metadata: {
        language_detected: languageDetected,
        text_regions: Math.max(bestText ? 1 : 0, bestBlocks),
        has_tables: hasTables,
        has_handwriting: confidence === "low" && bestText.length > 0,
        preprocessing_applied: preprocessingApplied,
        passes_run: passesRun,
      },
      warnings,
    };
  } finally {
    await worker.terminate();
  }
}
