// Builds ATS-friendly Word and PDF files in the browser.
// Single column, standard headings, plain fonts, no tables, images or icons.
import { Document, Packer, Paragraph, TextRun, AlignmentType, BorderStyle, TabStopType } from "docx";
import { jsPDF } from "jspdf";

const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
const joinNonEmpty = (parts, sep) => parts.map(clean).filter(Boolean).join(sep);

// Turn the tailored resume into a simple list of blocks shared by both exporters.
export function resumeBlocks(r) {
  const blocks = [];
  blocks.push({ type: "name", text: clean(r.name) });
  const contact = joinNonEmpty([r.contact?.email, r.contact?.phone, r.contact?.location, ...(r.contact?.links || [])], " | ");
  if (contact) blocks.push({ type: "contact", text: contact });
  if (clean(r.headline)) blocks.push({ type: "headline", text: clean(r.headline) });

  if (clean(r.summary)) {
    blocks.push({ type: "heading", text: "Summary" });
    blocks.push({ type: "para", text: clean(r.summary) });
  }
  if (r.skills?.length) {
    blocks.push({ type: "heading", text: "Skills" });
    blocks.push({ type: "para", text: r.skills.map(clean).filter(Boolean).join(", ") });
  }
  if (r.experience?.length) {
    blocks.push({ type: "heading", text: "Experience" });
    for (const e of r.experience) {
      blocks.push({ type: "role", left: joinNonEmpty([e.title, e.company], ", "), right: clean(e.dates) });
      if (clean(e.location)) blocks.push({ type: "sub", text: clean(e.location) });
      for (const b of e.bullets || []) if (clean(b)) blocks.push({ type: "bullet", text: clean(b) });
    }
  }
  if (r.projects?.length) {
    blocks.push({ type: "heading", text: "Projects" });
    for (const p of r.projects) {
      blocks.push({ type: "role", left: clean(p.name), right: "" });
      for (const b of p.bullets || []) if (clean(b)) blocks.push({ type: "bullet", text: clean(b) });
    }
  }
  if (r.education?.length) {
    blocks.push({ type: "heading", text: "Education" });
    for (const e of r.education) {
      blocks.push({ type: "role", left: joinNonEmpty([e.degree, e.school], ", "), right: clean(e.dates) });
      if (clean(e.details)) blocks.push({ type: "sub", text: clean(e.details) });
    }
  }
  if (r.certifications?.length) {
    blocks.push({ type: "heading", text: "Certifications" });
    for (const c of r.certifications) if (clean(c)) blocks.push({ type: "bullet", text: clean(c) });
  }
  for (const s of r.other_sections || []) {
    if (!clean(s.heading) || !s.items?.length) continue;
    blocks.push({ type: "heading", text: clean(s.heading) });
    for (const i of s.items) if (clean(i)) blocks.push({ type: "bullet", text: clean(i) });
  }
  return blocks;
}

function fileBase(name, suffix) {
  const n = clean(name).replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "Resume";
  return `${n}_${suffix}`;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- Word ----------
const FONT = "Calibri";

function docxParagraphs(blocks) {
  const out = [];
  for (const b of blocks) {
    switch (b.type) {
      case "name":
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new TextRun({ text: b.text, bold: true, size: 32, font: FONT })] }));
        break;
      case "contact":
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new TextRun({ text: b.text, size: 20, font: FONT })] }));
        break;
      case "headline":
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: b.text, size: 22, italics: true, font: FONT })] }));
        break;
      case "heading":
        out.push(
          new Paragraph({
            spacing: { before: 200, after: 80 },
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "000000", space: 1 } },
            children: [new TextRun({ text: b.text.toUpperCase(), bold: true, size: 22, font: FONT })],
          })
        );
        break;
      case "role":
        out.push(
          new Paragraph({
            spacing: { before: 100, after: 20 },
            tabStops: [{ type: TabStopType.RIGHT, position: 10000 }],
            children: [new TextRun({ text: b.left, bold: true, size: 21, font: FONT }), ...(b.right ? [new TextRun({ text: `\t${b.right}`, size: 21, font: FONT })] : [])],
          })
        );
        break;
      case "sub":
        out.push(new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: b.text, italics: true, size: 20, font: FONT })] }));
        break;
      case "bullet":
        out.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 30 }, children: [new TextRun({ text: b.text, size: 21, font: FONT })] }));
        break;
      default:
        out.push(new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: b.text, size: 21, font: FONT })] }));
    }
  }
  return out;
}

const PAGE = { margin: { top: 720, bottom: 720, left: 900, right: 900 } };

export async function resumeDocx(r) {
  const doc = new Document({
    creator: "Resume Tailor",
    title: `${clean(r.name)} Resume`,
    sections: [{ properties: { page: PAGE }, children: docxParagraphs(resumeBlocks(r)) }],
  });
  downloadBlob(await Packer.toBlob(doc), `${fileBase(r.name, "Resume")}.docx`);
}

export async function coverLetterDocx(r) {
  const paras = (r.cover_letter || "").split(/\n+/).map((t) => t.trim()).filter(Boolean);
  const doc = new Document({
    creator: "Resume Tailor",
    title: `${clean(r.name)} Cover Letter`,
    sections: [
      {
        properties: { page: PAGE },
        children: paras.map((t) => new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: t, size: 22, font: FONT })] })),
      },
    ],
  });
  downloadBlob(await Packer.toBlob(doc), `${fileBase(r.name, "Cover_Letter")}.docx`);
}

// ---------- PDF ----------
function pdfWriter() {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 50;
  let y = M;
  const ensure = (h) => {
    if (y + h > H - M) {
      pdf.addPage();
      y = M;
    }
  };
  const write = (text, { size = 10.5, style = "normal", align = "left", indent = 0, gap = 2 } = {}) => {
    pdf.setFont("helvetica", style);
    pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(text, W - 2 * M - indent);
    const lh = size * 1.25;
    for (const line of lines) {
      ensure(lh);
      const x = align === "center" ? W / 2 : M + indent;
      pdf.text(line, x, y + size, { align: align === "center" ? "center" : "left" });
      y += lh;
    }
    y += gap;
  };
  return { pdf, W, M, write, get y() { return y; }, set y(v) { y = v; }, ensure };
}

export function resumePdf(r) {
  const w = pdfWriter();
  const { pdf, W, M } = w;
  for (const b of resumeBlocks(r)) {
    switch (b.type) {
      case "name":
        w.write(b.text, { size: 18, style: "bold", align: "center", gap: 2 });
        break;
      case "contact":
        w.write(b.text, { size: 9.5, align: "center", gap: 2 });
        break;
      case "headline":
        w.write(b.text, { size: 10.5, style: "italic", align: "center", gap: 4 });
        break;
      case "heading":
        w.y += 8;
        w.ensure(24);
        w.write(b.text.toUpperCase(), { size: 11, style: "bold", gap: 0 });
        pdf.setLineWidth(0.6);
        pdf.line(M, w.y + 1, W - M, w.y + 1);
        w.y += 6;
        break;
      case "role": {
        w.ensure(16);
        w.y += 3;
        if (b.right) {
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(10.5);
          const rw = pdf.getTextWidth(b.right);
          pdf.text(b.right, W - M - rw, w.y + 10.5);
          // Keep the left text clear of the dates.
          const startY = w.y;
          pdf.setFont("helvetica", "bold");
          const lines = pdf.splitTextToSize(b.left, W - 2 * M - rw - 12);
          for (const line of lines) {
            pdf.text(line, M, w.y + 10.5);
            w.y += 13;
          }
          if (w.y === startY) w.y += 13;
          w.y += 1;
        } else {
          w.write(b.left, { style: "bold", gap: 1 });
        }
        break;
      }
      case "sub":
        w.write(b.text, { size: 10, style: "italic", gap: 2 });
        break;
      case "bullet": {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10.5);
        const lines = pdf.splitTextToSize(b.text, W - 2 * M - 14);
        lines.forEach((line, i) => {
          w.ensure(13.2);
          if (i === 0) pdf.text("-", M + 3, w.y + 10.5);
          pdf.text(line, M + 14, w.y + 10.5);
          w.y += 13.2;
        });
        w.y += 1.5;
        break;
      }
      default:
        w.write(b.text, { gap: 3 });
    }
  }
  pdf.setProperties({ title: `${clean(r.name)} Resume`, creator: "Resume Tailor" });
  pdf.save(`${fileBase(r.name, "Resume")}.pdf`);
}

export function coverLetterPdf(r) {
  const w = pdfWriter();
  for (const p of (r.cover_letter || "").split(/\n+/).map((t) => t.trim()).filter(Boolean)) {
    w.write(p, { size: 11, gap: 10 });
  }
  w.pdf.setProperties({ title: `${clean(r.name)} Cover Letter`, creator: "Resume Tailor" });
  w.pdf.save(`${fileBase(r.name, "Cover_Letter")}.pdf`);
}
