// Reads an uploaded resume entirely in the browser. Nothing is uploaded here.
import * as pdfjs from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import mammoth from "mammoth";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

async function readPdf(buffer) {
  const doc = await pdfjs.getDocument({ data: buffer }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    // Rebuild lines using the vertical position of each text item.
    let lastY = null;
    let line = "";
    const lines = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = Math.round(item.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 2) {
        lines.push(line.trim());
        line = "";
      }
      line += item.str;
      if (item.hasEOL) {
        lines.push(line.trim());
        line = "";
      }
      lastY = y;
    }
    if (line.trim()) lines.push(line.trim());
    pages.push(lines.filter(Boolean).join("\n"));
  }
  return { text: pages.join("\n\n"), pages: doc.numPages };
}

async function readDocx(buffer) {
  const { value } = await mammoth.extractRawText({ arrayBuffer: buffer });
  // Mammoth's HTML output tells us whether the file uses tables, which ATS often misreads.
  const html = await mammoth.convertToHtml({ arrayBuffer: buffer });
  return { text: value, hasTables: /<table/i.test(html.value) };
}

export async function readResumeFile(file) {
  const name = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();
  let info;
  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    info = { ...(await readPdf(buffer)), format: "pdf" };
  } else if (name.endsWith(".docx")) {
    info = { ...(await readDocx(buffer)), format: "docx" };
  } else if (name.endsWith(".txt")) {
    info = { text: new TextDecoder().decode(buffer), format: "txt" };
  } else if (name.endsWith(".doc")) {
    throw new Error("Old .doc files aren't supported. Please save it as .docx or PDF and try again.");
  } else {
    throw new Error("Please upload a PDF, Word (.docx) or .txt file.");
  }
  info.text = info.text.replace(/ /g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return info;
}
