/**
 * Document Parse API — extracts text from PDF/TXT/MD uploads and generates course outlines.
 * Hardened with Malware & Indirect AI-Malware Shield:
 *   - Magic-byte verification (%PDF-, blocks PE/ELF/PHP executables & embedded PDF /JavaScript)
 *   - Configurable upload size cap
 *   - Indirect prompt-injection scanner + strict <untrusted_data> XML boundary isolation
 *   - Multi-provider AI router with automatic failover
 */

import { generateTextWithFallback } from "@/lib/ai-provider-router";
import {
  extractClientIp,
  inspectTextSecurity,
  inspectUploadedFile,
  isolateUntrustedDocumentForLlm,
  loadSecuritySettings,
  recordSecurityThreatAsync,
} from "@/lib/ai-security-guard";
import { resolveModel } from "@/lib/model-router";

export async function POST(req: Request) {
  const clientIp = extractClientIp(req);
  const secSettings = await loadSecuritySettings();

  const formData = await req.formData();
  const file = formData.get("file") as File;
  const userModel = formData.get("userModel") as string | null;
  const plan = (formData.get("plan") as string) || "free";

  if (!file) {
    return Response.json({ error: "No file provided" }, { status: 400 });
  }

  const fileName = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());

  // 1. Magic-byte & Malware Signature Inspection
  const uploadVerdict = inspectUploadedFile(fileName, buffer, secSettings);
  if (uploadVerdict.action !== "allow") {
    recordSecurityThreatAsync({
      severity: uploadVerdict.severity === "none" ? "high" : uploadVerdict.severity,
      category: "malicious_upload",
      actionTaken: uploadVerdict.action,
      route: "/api/parse",
      ip: clientIp,
      snippet: `file=${file.name} (${buffer.length} bytes)`,
      matchedRules: uploadVerdict.matchedRules,
    });
    if (!uploadVerdict.allowed) {
      return Response.json(
        {
          error: uploadVerdict.reason,
          shield: "upload-malware-guard",
          matchedRules: uploadVerdict.matchedRules,
        },
        { status: 403 }
      );
    }
  }

  let textContent: string;
  try {
    if (fileName.endsWith(".pdf")) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const pdfParse = require("pdf-parse");
        const data = await pdfParse(buffer);
        textContent = data.text;
      } catch {
        return Response.json(
          { error: "PDF parsing failed. Make sure pdf-parse is installed." },
          { status: 500 }
        );
      }
    } else if (fileName.endsWith(".txt") || fileName.endsWith(".md")) {
      textContent = buffer.toString("utf-8");
    } else {
      return Response.json(
        { error: "Unsupported file type. Use PDF, TXT, or MD." },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error("[Parse Error]", error);
    return Response.json({ error: "File reading failed" }, { status: 500 });
  }

  if (!textContent || textContent.trim().length < 50) {
    return Response.json({ error: "File content too short or empty" }, { status: 400 });
  }

  // 2. Indirect AI-Malware & Hidden Prompt-Injection Scan inside extracted text
  const truncatedRaw = textContent.slice(0, 8000);
  const ragVerdict = inspectTextSecurity(truncatedRaw, secSettings, "rag_doc");
  if (ragVerdict.action !== "allow") {
    recordSecurityThreatAsync({
      severity: ragVerdict.severity === "none" ? "high" : ragVerdict.severity,
      category: ragVerdict.category || "indirect_ai_malware",
      actionTaken: ragVerdict.action,
      route: "/api/parse",
      ip: clientIp,
      snippet: truncatedRaw.slice(0, 200),
      matchedRules: ragVerdict.matchedRules,
    });
    if (!ragVerdict.allowed) {
      return Response.json(
        {
          error: ragVerdict.reason,
          shield: "indirect-ai-malware-guard",
          matchedRules: ragVerdict.matchedRules,
        },
        { status: 403 }
      );
    }
  }

  const isolatedDocument = isolateUntrustedDocumentForLlm(ragVerdict.sanitizedText, file.name);
  const model = resolveModel("generation", userModel || "gemini-2.5-flash", plan);

  try {
    const { result } = await generateTextWithFallback({
      requestedModel: model,
      prompt: `Analyze this document and generate a structured course outline.

${isolatedDocument}

Respond ONLY with valid JSON (no markdown):
{
  "title": "Course title derived from the document",
  "summary": "2-3 sentence summary of the document",
  "outline": [
    {
      "section": "Section title",
      "keyTopics": ["topic1", "topic2"],
      "estimatedMinutes": 10
    }
  ],
  "suggestedQuizzes": [
    {
      "question": "Quiz question",
      "type": "choice",
      "options": ["A", "B", "C", "D"],
      "answer": 0
    }
  ],
  "suggestedKPs": ["knowledge point 1", "knowledge point 2"]
}

Use the same language as the document content.`,
      maxOutputTokens: 2000,
    });

    const text = result.text.trim();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return Response.json({ error: "Failed to generate outline" }, { status: 500 });
    }

    const parsed = JSON.parse(jsonMatch[0]);
    return Response.json({
      fileName: file.name,
      textLength: textContent.length,
      ...parsed,
    });
  } catch (error) {
    console.error("[Parse Outline Error]", error);
    return Response.json({ error: "Course generation failed" }, { status: 500 });
  }
}
