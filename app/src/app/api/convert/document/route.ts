/**
 * MarkItDown Document-to-Markdown Conversion API (`POST /api/convert/document`).
 * Deterministically converts PDF, DOCX, PPTX, XLSX, CSV, TSV, HTML, JSON, MD, and TXT
 * into clean, token-efficient Markdown WITHOUT invoking any LLM.
 * Hardened with Malware Magic-Byte Guard + Indirect Prompt-Injection Scanner.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  convertDocumentBufferToMarkdown,
  getFileExtension,
  SUPPORTED_DOCUMENT_EXTENSIONS,
} from "@/lib/markitdown-converter";
import {
  checkRequestRateAndIp,
  extractClientIp,
  inspectTextSecurity,
  inspectUploadedFile,
  loadSecuritySettings,
  recordSecurityThreatAsync,
} from "@/lib/ai-security-guard";

export const runtime = "nodejs";

const OOXML_EXTENSIONS = new Set([".docx", ".pptx", ".xlsx"]);

export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request);
  const secSettings = await loadSecuritySettings();

  const rateVerdict = checkRequestRateAndIp(clientIp, "/api/convert/document", secSettings);
  if (!rateVerdict.allowed) {
    return NextResponse.json({ error: rateVerdict.reason }, { status: 429 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form payload." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No document file provided." }, { status: 400 });
  }

  const ext = getFileExtension(file.name);
  if (!(SUPPORTED_DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)) {
    return NextResponse.json(
      {
        error: `Unsupported file format "${ext || "unknown"}". Supported: ${SUPPORTED_DOCUMENT_EXTENSIONS.join(", ")}`,
      },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length === 0) {
    return NextResponse.json({ error: "Uploaded file is empty." }, { status: 400 });
  }

  // 1. Magic-byte & Malware Signature Inspection
  const uploadVerdict = inspectUploadedFile(file.name, buffer, secSettings);
  if (uploadVerdict.action !== "allow") {
    recordSecurityThreatAsync({
      severity: uploadVerdict.severity === "none" ? "high" : uploadVerdict.severity,
      category: "malicious_upload",
      actionTaken: uploadVerdict.action,
      route: "/api/convert/document",
      ip: clientIp,
      snippet: `file=${file.name} (${buffer.length} bytes)`,
      matchedRules: uploadVerdict.matchedRules,
    });
    if (!uploadVerdict.allowed) {
      return NextResponse.json(
        { error: uploadVerdict.reason, shield: "upload-malware-guard" },
        { status: 403 }
      );
    }
  }

  // Verify ZIP magic bytes (PK\x03\x04) for OOXML formats (.docx/.pptx/.xlsx)
  if (
    OOXML_EXTENSIONS.has(ext) &&
    (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b)
  ) {
    return NextResponse.json(
      { error: `File ${ext.toUpperCase()} tidak valid (signature arsip OOXML rusak).` },
      { status: 400 }
    );
  }

  // 2. Deterministic MarkItDown Conversion (ZERO LLM tokens used!)
  try {
    const result = await convertDocumentBufferToMarkdown(file.name, buffer);

    // 3. Indirect Prompt-Injection Scan on extracted Markdown before returning to composer
    if (result.markdown) {
      const textVerdict = inspectTextSecurity(result.markdown, secSettings, "rag_doc");
      if (textVerdict.action !== "allow") {
        recordSecurityThreatAsync({
          severity: textVerdict.severity === "none" ? "medium" : textVerdict.severity,
          category: textVerdict.category || "indirect_ai_malware",
          actionTaken: textVerdict.action,
          route: "/api/convert/document",
          ip: clientIp,
          snippet: result.markdown.slice(0, 200),
          matchedRules: textVerdict.matchedRules,
        });
        if (!textVerdict.allowed) {
          return NextResponse.json(
            { error: textVerdict.reason, shield: "indirect-ai-malware-guard" },
            { status: 403 }
          );
        }
        result.markdown = textVerdict.sanitizedText;
      }
    }

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to convert document to Markdown.";
    return NextResponse.json({ error: msg }, { status: 422 });
  }
}
