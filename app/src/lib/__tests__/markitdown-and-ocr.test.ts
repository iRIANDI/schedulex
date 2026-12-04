import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  convertDocumentBufferToMarkdown,
  csvToMarkdown,
  docxXmlToMarkdown,
  htmlToMarkdown,
  jsonToMarkdown,
} from "@/lib/markitdown-converter";
import {
  analyzeImageLuminance,
  classifyOcrConfidence,
  computeOtsuThreshold,
  formatOcrTextToMarkdown,
  preprocessRgbaForOcr,
} from "@/lib/image-ocr-engine";

describe("MarkItDown document-to-Markdown converter", () => {
  it("converts CSV rows into clean Markdown pipe tables", () => {
    const csv = `Day,Subject,Duration\nMonday,Mathematics,45m\nWednesday,"Piano, Scales",30m`;
    const md = csvToMarkdown(csv);
    expect(md).toContain("| Day | Subject | Duration |");
    expect(md).toContain("| --- | --- | --- |");
    expect(md).toContain("| Wednesday | Piano, Scales | 30m |");
  });

  it("strips scripts/styles and converts HTML headings, lists, and tables to Markdown", () => {
    const html = `<html><head><style>body{color:red}</style><script>alert(1)</script></head><body><h1>Study Plan</h1><p>Focus on <strong>Algebra</strong>.</p><ul><li>Linear equations</li><li>Functions</li></ul><table><tr><th>Week</th><th>Goal</th></tr><tr><td>1</td><td>Foundations</td></tr></table></body></html>`;
    const md = htmlToMarkdown(html);
    expect(md).not.toContain("alert(1)");
    expect(md).not.toContain("color:red");
    expect(md).toContain("# Study Plan");
    expect(md).toContain("**Algebra**");
    expect(md).toContain("- Linear equations");
    expect(md).toContain("| Week | Goal |");
  });

  it("converts Word OOXML paragraphs, headings, lists, and tables to Markdown", () => {
    const xml = `
      <w:document>
        <w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Syllabus Overview</w:t></w:r></w:p>
          <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>Practice 30 minutes daily</w:t></w:r></w:p>
          <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Module</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Hours</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>AI Basics</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>4h</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
        </w:body>
      </w:document>`;
    const md = docxXmlToMarkdown(xml);
    expect(md).toContain("# Syllabus Overview");
    expect(md).toContain("- Practice 30 minutes daily");
    expect(md).toContain("| Module | Hours |");
    expect(md).toContain("| AI Basics | 4h |");
  });

  it("converts zipped DOCX, PPTX, and XLSX buffers end-to-end with token-saving stats", async () => {
    const docxZip = new JSZip();
    docxZip.file(
      "word/document.xml",
      `<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Piano Curriculum</w:t></w:r></w:p><w:p><w:r><w:t>Chords & arpeggios</w:t></w:r></w:p></w:body></w:document>`
    );
    const docxBuf = await docxZip.generateAsync({ type: "nodebuffer" });
    const docxRes = await convertDocumentBufferToMarkdown("piano-guide.docx", docxBuf);
    expect(docxRes.ok).toBe(true);
    expect(docxRes.markdown).toContain("# Piano Curriculum");
    expect(docxRes.markdown).toContain("Chords & arpeggios");
    expect(docxRes.stats.wordCount).toBeGreaterThanOrEqual(4);

    const pptxZip = new JSZip();
    pptxZip.file(
      "ppt/slides/slide1.xml",
      `<p:sld><a:p><a:r><a:t>Math Olympiad Week 1</a:t></a:r></a:p><a:p><a:r><a:t>Number Theory basics</a:t></a:r></a:p></p:sld>`
    );
    const pptxBuf = await pptxZip.generateAsync({ type: "nodebuffer" });
    const pptxRes = await convertDocumentBufferToMarkdown("olympiad.pptx", pptxBuf);
    expect(pptxRes.ok).toBe(true);
    expect(pptxRes.markdown).toContain("## Slide 1: Math Olympiad Week 1");
    expect(pptxRes.markdown).toContain("- Number Theory basics");

    const xlsxZip = new JSZip();
    xlsxZip.file("xl/sharedStrings.xml", `<sst><si><t>Topic</t></si><si><t>Geometry</t></si></sst>`);
    xlsxZip.file(
      "xl/worksheets/sheet1.xml",
      `<worksheet><sheetData><row><c t="s"><v>0</v></c></row><row><c t="s"><v>1</v></c></row></sheetData></worksheet>`
    );
    const xlsxBuf = await xlsxZip.generateAsync({ type: "nodebuffer" });
    const xlsxRes = await convertDocumentBufferToMarkdown("tracker.xlsx", xlsxBuf);
    expect(xlsxRes.ok).toBe(true);
    expect(xlsxRes.markdown).toContain("| Topic |");
    expect(xlsxRes.markdown).toContain("| Geometry |");
  });

  it("converts JSON arrays to Markdown tables", () => {
    const md = jsonToMarkdown(JSON.stringify([{ skill: "Coding", hours: 3 }, { skill: "Piano", hours: 2 }]));
    expect(md).toContain("| skill | hours |");
    expect(md).toContain("| Coding | 3 |");
  });
});

describe("SkillsBench image-ocr preprocessing & schema helpers", () => {
  it("detects dark backgrounds, computes Otsu threshold, and stretches contrast cleanly", () => {
    // 4x4 dark background (RGB ~20) with bright white text pixels (RGB 240)
    const rgba = new Uint8ClampedArray(16 * 4);
    for (let i = 0; i < 16; i++) {
      const val = i < 4 ? 240 : 20;
      rgba[i * 4] = val;
      rgba[i * 4 + 1] = val;
      rgba[i * 4 + 2] = val;
      rgba[i * 4 + 3] = 255;
    }

    const analysis = analyzeImageLuminance(rgba);
    expect(analysis.isDarkBackground).toBe(true);

    const gray = new Uint8Array(16).map((_, i) => (i < 4 ? 240 : 20));
    const thr = computeOtsuThreshold(gray);
    expect(thr).toBeGreaterThanOrEqual(20);
    expect(thr).toBeLessThan(240);

    const inverted = preprocessRgbaForOcr(rgba, 4, 4, { invert: true, sharpen: false, otsuThreshold: true });
    // After inverting dark bg -> bright white bg (255) & bright text -> dark ink (0)
    expect(inverted[0]).toBe(0);
    expect(inverted[15 * 4]).toBe(255);
  });

  it("classifies OCR confidence and formats bilingual Indonesian/English Markdown output", () => {
    expect(classifyOcrConfidence(91)).toBe("high");
    expect(classifyOcrConfidence(64)).toBe("medium");
    expect(classifyOcrConfidence(38)).toBe("low");

    const res = formatOcrTextToMarkdown(
      "jadwal_les.jpg",
      "Jadwal belajar hari Senin jam 16:00\nMateri Bab 1 Matematika dasar untuk kelas 4",
      89.4
    );
    expect(res.languageDetected).toBe("id");
    expect(res.markdown).toContain("# OCR: jadwal les");
    expect(res.markdown).toContain("high confidence, 89%");
    expect(res.markdown).toContain("Matematika dasar");
  });
});
