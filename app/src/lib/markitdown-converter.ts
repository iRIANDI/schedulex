/**
 * Built-in MarkItDown-compatible Document-to-Markdown Converter (inspired by microsoft/markitdown).
 * Deterministically converts PDF, DOCX, PPTX, XLSX, CSV, TSV, HTML, JSON, TXT, and MD files into
 * clean, token-efficient Markdown BEFORE any LLM sees the content — zero LLM tokens wasted parsing raw binaries.
 */

import JSZip from "jszip";

export const SUPPORTED_DOCUMENT_EXTENSIONS = [
  ".pdf",
  ".docx",
  ".pptx",
  ".xlsx",
  ".csv",
  ".tsv",
  ".html",
  ".htm",
  ".json",
  ".md",
  ".txt",
] as const;

export type SupportedDocumentExtension = (typeof SUPPORTED_DOCUMENT_EXTENSIONS)[number];

export interface MarkItDownStats {
  rawBytes: number;
  markdownChars: number;
  estimatedRawTokens: number;
  estimatedMarkdownTokens: number;
  tokenSavingsPct: number;
  wordCount: number;
  headingCount: number;
  tableCount: number;
}

export interface MarkItDownResult {
  ok: boolean;
  filename: string;
  extension: string;
  title: string;
  markdown: string;
  stats: MarkItDownStats;
  warnings: string[];
}

const MAX_MARKDOWN_CHARS = 18_000;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

function escapePipeCell(cell: string): string {
  return cell.replace(/\r?\n/g, " ").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
}

export function buildMarkdownTable(rows: string[][]): string {
  const cleaned = rows
    .map((r) => r.map(escapePipeCell))
    .filter((r) => r.some((cell) => cell.length > 0));
  if (cleaned.length === 0) return "";
  const colCount = cleaned.reduce((max, r) => Math.max(max, r.length), 0);
  if (colCount === 0) return "";
  const padRow = (r: string[]) =>
    Array.from({ length: colCount }, (_, i) => r[i] ?? "");
  const header = padRow(cleaned[0]);
  const separator = Array.from({ length: colCount }, () => "---");
  const body = cleaned.slice(1).map(padRow);
  return [
    `| ${header.join(" | ")} |`,
    `| ${separator.join(" | ")} |`,
    ...body.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

/** RFC 4180 CSV / TSV parser -> clean Markdown pipe table */
export function csvToMarkdown(text: string, delimiter: "," | "\t" = ","): string {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return buildMarkdownTable(rows.slice(0, 200));
}

/** Deterministic HTML -> clean Markdown converter */
export function htmlToMarkdown(html: string): string {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // Convert HTML tables first
  s = s.replace(/<table[\s\S]*?<\/table>/gi, (tableHtml) => {
    const rowMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    const rows = rowMatches.map((tr) => {
      const cells = tr.match(/<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi) ?? [];
      return cells.map((c) => decodeXmlEntities(c.replace(/<[^>]+>/g, " ")));
    });
    const mdTable = buildMarkdownTable(rows);
    return mdTable ? `\n\n${mdTable}\n\n` : "";
  });

  // Headings
  for (let level = 1; level <= 6; level++) {
    const prefix = "#".repeat(level);
    const re = new RegExp(`<h${level}[^>]*>([\\s\\S]*?)<\\/h${level}>`, "gi");
    s = s.replace(re, (_, inner: string) => `\n\n${prefix} ${inner.replace(/<[^>]+>/g, "").trim()}\n\n`);
  }

  // Inline formatting & links
  s = s
    .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
      const cleanLabel = label.replace(/<[^>]+>/g, "").trim();
      return cleanLabel ? `[${cleanLabel}](${href})` : href;
    })
    .replace(/<(?:strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/(?:strong|b)>/gi, "**$1**")
    .replace(/<(?:em|i)(?:\s[^>]*)?>([\s\S]*?)<\/(?:em|i)>/gi, "*$1*")
    .replace(/<code(?:\s[^>]*)?>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner: string) => `\n- ${inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}`)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|blockquote|ul|ol|header|footer)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");

  return normalizeMarkdown(decodeXmlEntities(s));
}

/** Structured JSON -> compact Markdown outline or table */
export function jsonToMarkdown(raw: string): string {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((x) => x && typeof x === "object" && !Array.isArray(x))) {
    const keys = Array.from(
      new Set(parsed.slice(0, 50).flatMap((item) => Object.keys(item as Record<string, unknown>)))
    ).slice(0, 12);
    const rows = [
      keys,
      ...parsed.slice(0, 80).map((item) =>
        keys.map((k) => {
          const val = (item as Record<string, unknown>)[k];
          return val === null || val === undefined
            ? ""
            : typeof val === "object"
              ? JSON.stringify(val)
              : String(val);
        })
      ),
    ];
    return buildMarkdownTable(rows);
  }

  const lines: string[] = [];
  const walk = (node: unknown, depth: number) => {
    if (lines.length > 220) return;
    const indent = "  ".repeat(Math.min(depth, 4));
    if (Array.isArray(node)) {
      node.slice(0, 40).forEach((item) => {
        if (item && typeof item === "object") {
          lines.push(`${indent}-`);
          walk(item, depth + 1);
        } else {
          lines.push(`${indent}- ${String(item ?? "")}`);
        }
      });
    } else if (node && typeof node === "object") {
      for (const [k, v] of Object.entries(node as Record<string, unknown>).slice(0, 60)) {
        if (v && typeof v === "object") {
          lines.push(`${indent}- **${k}**:`);
          walk(v, depth + 1);
        } else {
          lines.push(`${indent}- **${k}**: ${String(v ?? "")}`);
        }
      }
    } else {
      lines.push(String(node ?? ""));
    }
  };
  walk(parsed, 0);
  return normalizeMarkdown(lines.join("\n"));
}

/** Word OOXML (`word/document.xml`) -> Markdown preserving headings, lists, and tables */
export function docxXmlToMarkdown(xml: string): string {
  const out: string[] = [];

  // Process top-level tables and paragraphs in document order
  const blockRegex = /<w:tbl[\s>][\s\S]*?<\/w:tbl>|<w:p[\s>][\s\S]*?<\/w:p>/g;
  const extractRunsText = (fragment: string): string => {
    const pieces: string[] = [];
    const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br(?:\s[^>]*)?\/>/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(fragment)) !== null) {
      if (m[0].startsWith("<w:tab")) pieces.push(" ");
      else if (m[0].startsWith("<w:br")) pieces.push("\n");
      else if (m[1]) pieces.push(decodeXmlEntities(m[1]));
    }
    return pieces.join("").replace(/[ \t]+/g, " ").trim();
  };

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(xml)) !== null) {
    const block = match[0];
    if (block.startsWith("<w:tbl")) {
      const trMatches = block.match(/<w:tr[\s>][\s\S]*?<\/w:tr>/g) ?? [];
      const rows = trMatches.map((tr) => {
        const tcMatches = tr.match(/<w:tc[\s>][\s\S]*?<\/w:tc>/g) ?? [];
        return tcMatches.map((tc) => extractRunsText(tc));
      });
      const mdTbl = buildMarkdownTable(rows);
      if (mdTbl) out.push(mdTbl);
      continue;
    }

    const text = extractRunsText(block);
    if (!text) continue;

    const headingMatch = block.match(/<w:pStyle[^>]*w:val="(?:Heading|Title)(\d)?"/i);
    const isList = /<w:numPr[\s>]/.test(block);
    if (headingMatch) {
      const lvl = Math.min(6, Math.max(1, Number(headingMatch[1] || 1)));
      out.push(`${"#".repeat(lvl)} ${text}`);
    } else if (isList) {
      out.push(`- ${text}`);
    } else {
      out.push(text);
    }
  }

  return normalizeMarkdown(out.join("\n\n"));
}

/** PowerPoint OOXML (`.pptx`) -> Markdown slides */
export async function pptxZipToMarkdown(zip: JSZip): Promise<string> {
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    });

  const sections: string[] = [];
  for (let i = 0; i < slidePaths.length; i++) {
    const xml = await zip.file(slidePaths[i])?.async("string");
    if (!xml) continue;
    const paraMatches = xml.match(/<a:p[\s>][\s\S]*?<\/a:p>/g) ?? [];
    const lines: string[] = [];
    for (const p of paraMatches) {
      const tMatches = p.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g) ?? [];
      const text = tMatches
        .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, "")))
        .join("")
        .replace(/\s+/g, " ")
        .trim();
      if (text) lines.push(text);
    }
    if (lines.length > 0) {
      const [first, ...rest] = lines;
      sections.push(
        `## Slide ${i + 1}: ${first}\n\n${rest.map((l) => `- ${l}`).join("\n")}`.trim()
      );
    }
  }

  return normalizeMarkdown(sections.join("\n\n"));
}

/** Excel OOXML (`.xlsx`) -> Markdown tables per worksheet */
export async function xlsxZipToMarkdown(zip: JSZip): Promise<string> {
  const sharedStrings: string[] = [];
  const ssXml = await zip.file("xl/sharedStrings.xml")?.async("string");
  if (ssXml) {
    const siMatches = ssXml.match(/<si[\s>][\s\S]*?<\/si>/g) ?? [];
    for (const si of siMatches) {
      const tMatches = si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? [];
      sharedStrings.push(
        tMatches.map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ""))).join("")
      );
    }
  }

  const sheetPaths = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/sheet(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.match(/sheet(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    });

  const sections: string[] = [];
  for (let sIdx = 0; sIdx < sheetPaths.length; sIdx++) {
    const xml = await zip.file(sheetPaths[sIdx])?.async("string");
    if (!xml) continue;
    const rowMatches = xml.match(/<row[\s>][\s\S]*?<\/row>/g) ?? [];
    const rows: string[][] = [];
    for (const rXml of rowMatches.slice(0, 150)) {
      const cells = rXml.match(/<c[\s>][\s\S]*?<\/c>/g) ?? [];
      const rowVals: string[] = [];
      for (const cXml of cells) {
        const typeMatch = cXml.match(/\bt="([^"]+)"/);
        const cellType = typeMatch?.[1] ?? "";
        if (cellType === "inlineStr") {
          const tMatch = cXml.match(/<t[^>]*>([\s\S]*?)<\/t>/);
          rowVals.push(tMatch ? decodeXmlEntities(tMatch[1]) : "");
        } else {
          const vMatch = cXml.match(/<v[^>]*>([\s\S]*?)<\/v>/);
          const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : "";
          if (cellType === "s") {
            const idx = Number(rawVal);
            rowVals.push(Number.isFinite(idx) ? (sharedStrings[idx] ?? "") : "");
          } else {
            rowVals.push(rawVal);
          }
        }
      }
      if (rowVals.some((v) => v.trim().length > 0)) {
        rows.push(rowVals);
      }
    }
    const mdTable = buildMarkdownTable(rows);
    if (mdTable) {
      sections.push(`## Sheet ${sIdx + 1}\n\n${mdTable}`);
    }
  }

  return normalizeMarkdown(sections.join("\n\n"));
}

/** Normalizes extracted text/PDF into clean, token-efficient Markdown */
export function normalizeMarkdown(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function structurePlainTextAsMarkdown(text: string, fallbackTitle: string): string {
  const lines = normalizeMarkdown(text).split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push("");
      continue;
    }
    // Convert bullet glyphs (•, ▪, ◦) into clean Markdown list items
    if (/^[•▪◦‣–—]\s+/.test(trimmed)) {
      out.push(`- ${trimmed.replace(/^[•▪◦‣–—]\s+/, "")}`);
    } else {
      out.push(trimmed);
    }
  }
  const md = normalizeMarkdown(out.join("\n"));
  if (!md) return "";
  return md.startsWith("#") ? md : `# ${fallbackTitle}\n\n${md}`;
}

function computeStats(rawBytes: number, markdown: string): MarkItDownStats {
  const markdownChars = markdown.length;
  const estimatedMarkdownTokens = Math.max(1, Math.ceil(markdownChars / 4));
  // Binary docs (PDF/DOCX/PPTX/XLSX) if base64-sent to multimodal LLM cost ~rawBytes/3 tokens
  const estimatedRawTokens = Math.max(estimatedMarkdownTokens, Math.ceil(rawBytes / 3));
  const tokenSavingsPct =
    estimatedRawTokens > 0
      ? Math.max(0, Math.min(99, Math.round(((estimatedRawTokens - estimatedMarkdownTokens) / estimatedRawTokens) * 100)))
      : 0;
  const words = markdown.split(/\s+/).filter(Boolean);
  const headingCount = (markdown.match(/^#{1,6}\s+/gm) ?? []).length;
  const tableCount = (markdown.match(/^\|(?:\s*---+\s*\|)+$/gm) ?? []).length;

  return {
    rawBytes,
    markdownChars,
    estimatedRawTokens,
    estimatedMarkdownTokens,
    tokenSavingsPct,
    wordCount: words.length,
    headingCount,
    tableCount,
  };
}

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

/**
 * Main MarkItDown-compatible entry point: deterministically converts any supported document buffer
 * into clean Markdown ready for low-token AI consumption.
 */
export async function convertDocumentBufferToMarkdown(
  filename: string,
  buffer: Buffer
): Promise<MarkItDownResult> {
  const ext = getFileExtension(filename);
  const baseTitle = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Document";
  const warnings: string[] = [];
  let markdown = "";

  if (ext === ".pdf") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require("pdf-parse") as (buf: Buffer) => Promise<{ text?: string; numpages?: number }>;
    const parsed = await pdfParse(buffer);
    const rawText = parsed?.text ?? "";
    if (!rawText.trim()) {
      warnings.push("PDF tidak memiliki lapisan teks (kemungkinan hasil scan). Unggah halaman sebagai gambar untuk OCR otomatis.");
    } else {
      markdown = structurePlainTextAsMarkdown(rawText, baseTitle);
    }
  } else if (ext === ".docx") {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file("word/document.xml")?.async("string");
    if (!docXml) {
      throw new Error("Invalid DOCX archive: missing word/document.xml");
    }
    const bodyMd = docxXmlToMarkdown(docXml);
    markdown = bodyMd.startsWith("#") ? bodyMd : `# ${baseTitle}\n\n${bodyMd}`;
  } else if (ext === ".pptx") {
    const zip = await JSZip.loadAsync(buffer);
    const slidesMd = await pptxZipToMarkdown(zip);
    markdown = `# ${baseTitle}\n\n${slidesMd}`;
  } else if (ext === ".xlsx") {
    const zip = await JSZip.loadAsync(buffer);
    const sheetsMd = await xlsxZipToMarkdown(zip);
    markdown = `# ${baseTitle}\n\n${sheetsMd}`;
  } else if (ext === ".csv" || ext === ".tsv") {
    const raw = buffer.toString("utf-8");
    const tableMd = csvToMarkdown(raw, ext === ".tsv" ? "\t" : ",");
    markdown = `# ${baseTitle}\n\n${tableMd}`;
  } else if (ext === ".html" || ext === ".htm") {
    const bodyMd = htmlToMarkdown(buffer.toString("utf-8"));
    markdown = bodyMd.startsWith("#") ? bodyMd : `# ${baseTitle}\n\n${bodyMd}`;
  } else if (ext === ".json") {
    const bodyMd = jsonToMarkdown(buffer.toString("utf-8"));
    markdown = `# ${baseTitle}\n\n${bodyMd}`;
  } else if (ext === ".md") {
    markdown = normalizeMarkdown(buffer.toString("utf-8"));
  } else if (ext === ".txt") {
    markdown = structurePlainTextAsMarkdown(buffer.toString("utf-8"), baseTitle);
  } else {
    throw new Error(
      `Format dokumen "${ext || "unknown"}" belum didukung. Gunakan PDF, DOCX, PPTX, XLSX, CSV, HTML, JSON, MD, atau TXT.`
    );
  }

  if (markdown.length > MAX_MARKDOWN_CHARS) {
    markdown = `${markdown.slice(0, MAX_MARKDOWN_CHARS)}\n\n<!-- Trimmed at ${MAX_MARKDOWN_CHARS} chars for optimal AI token budget -->`;
    warnings.push(`Dokumen panjang dipadatkan ke ${MAX_MARKDOWN_CHARS.toLocaleString()} karakter Markdown demi efisiensi token AI.`);
  }

  const firstHeading = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() || baseTitle;
  const stats = computeStats(buffer.length, markdown);

  return {
    ok: markdown.trim().length > 0,
    filename,
    extension: ext,
    title: firstHeading,
    markdown,
    stats,
    warnings,
  };
}
