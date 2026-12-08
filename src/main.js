import "./style.css";
import { readResumeFile } from "./parse.js";
import { extractKeywords, matchKeywords, atsChecks } from "./analyze.js";
import { resumeBlocks, resumeDocx, resumePdf, coverLetterDocx, coverLetterPdf } from "./export.js";

const $ = (id) => document.getElementById(id);
let resumeInfo = null;
let tailored = null;

function updateGo() {
  const ready = resumeInfo && $("jd").value.trim().length >= 100;
  $("go").disabled = !ready;
  $("go-hint").textContent = ready
    ? ""
    : !resumeInfo
      ? "Upload a resume and paste a job description to start."
      : "Paste the full job description (at least a few sentences).";
}

async function handleFile(file) {
  const status = $("file-status");
  status.hidden = false;
  status.className = "file-status";
  status.textContent = `Reading ${file.name}…`;
  resumeInfo = null;
  try {
    const info = await readResumeFile(file);
    if (info.text.length < 200) {
      status.className = "file-status error";
      status.textContent = "We could barely read any text in this file. If it's a scanned image or a design export, ATS systems can't read it either. Try a Word file or a text-based PDF.";
    } else {
      status.textContent = `✓ ${file.name} read (${info.text.split(/\s+/).length} words)`;
    }
    resumeInfo = info.text.length >= 200 ? info : null;
    $("drop-text").innerHTML = `<strong>${escapeHtml(file.name)}</strong><br /><small>Click to choose a different file</small>`;
  } catch (e) {
    status.className = "file-status error";
    status.textContent = e.message || "We couldn't read that file.";
  }
  updateGo();
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function chips(el, items, cls) {
  el.innerHTML = items.length ? items.map((k) => `<span class="chip ${cls}">${escapeHtml(k)}</span>`).join("") : `<span class="muted small">None</span>`;
}

function setRing(el, value) {
  el.textContent = value;
  el.style.setProperty("--p", value);
  el.dataset.level = value >= 75 ? "good" : value >= 50 ? "ok" : "low";
}

function resumeAsText(r) {
  return resumeBlocks(r)
    .map((b) => (b.type === "role" ? `${b.left} ${b.right}` : b.text))
    .join("\n");
}

function renderPreview(r) {
  const html = resumeBlocks(r)
    .map((b) => {
      switch (b.type) {
        case "name": return `<div class="p-name">${escapeHtml(b.text)}</div>`;
        case "contact": return `<div class="p-contact">${escapeHtml(b.text)}</div>`;
        case "headline": return `<div class="p-headline">${escapeHtml(b.text)}</div>`;
        case "heading": return `<div class="p-heading">${escapeHtml(b.text)}</div>`;
        case "role": return `<div class="p-role"><span>${escapeHtml(b.left)}</span><span>${escapeHtml(b.right)}</span></div>`;
        case "sub": return `<div class="p-sub">${escapeHtml(b.text)}</div>`;
        case "bullet": return `<div class="p-bullet">${escapeHtml(b.text)}</div>`;
        default: return `<p>${escapeHtml(b.text)}</p>`;
      }
    })
    .join("");
  $("preview").innerHTML = html;
}

async function run() {
  const jd = $("jd").value.trim();
  $("go").disabled = true;
  $("results").hidden = false;
  $("ai-results").hidden = true;
  $("ai-error").hidden = true;
  $("ai-loading").hidden = false;
  $("ai-status-card").hidden = false;
  tailored = null;

  // 1. Instant, in-browser analysis.
  const keywords = extractKeywords(jd);
  const before = matchKeywords(resumeInfo.text, keywords);
  setRing($("score-before"), before.score);
  $("score-after").textContent = "…";
  $("score-after").removeAttribute("data-level");
  chips($("kw-matched"), before.matched, "ok");
  chips($("kw-missing"), before.missing, "miss");
  $("checks").innerHTML = atsChecks(resumeInfo)
    .map((c) => `<li class="${c.ok ? "pass" : "warn"}"><span class="ic">${c.ok ? "✓" : "!"}</span><div><strong>${escapeHtml(c.title)}</strong><br /><span class="muted small">${escapeHtml(c.detail)}</span></div></li>`)
    .join("");
  $("results").scrollIntoView({ behavior: "smooth" });

  // 2. AI tailoring.
  try {
    const res = await fetch("/api/tailor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ resume: resumeInfo.text, jobDescription: jd, missingKeywords: before.missing }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.result) throw new Error(data.error || "Something went wrong. Please try again.");
    tailored = data.result;

    const after = matchKeywords(resumeAsText(tailored), keywords);
    setRing($("score-after"), after.score);
    $("changes").innerHTML = (tailored.changes || [])
      .map((c) => `<tr><td>${escapeHtml(c.section)}</td><td>${escapeHtml(c.change)}</td><td>${escapeHtml(c.reason)}</td></tr>`)
      .join("") || `<tr><td colspan="3" class="muted">No major changes were needed.</td></tr>`;
    const unsupported = tailored.keywords_not_supported || [];
    $("unsupported-wrap").hidden = unsupported.length === 0;
    chips($("kw-unsupported"), unsupported, "miss");
    renderPreview(tailored);
    $("cover").value = tailored.cover_letter || "";
    $("ai-status-card").hidden = true;
    $("ai-results").hidden = false;
  } catch (e) {
    $("ai-loading").hidden = true;
    $("ai-error").hidden = false;
    $("ai-error").textContent = `${e.message} Your keyword and ATS results above still apply.`;
    $("score-after").textContent = "–";
  } finally {
    updateGo();
  }
}

function withCover() {
  return { ...tailored, cover_letter: $("cover").value };
}

// Wire up events.
$("file").addEventListener("change", (e) => e.target.files[0] && handleFile(e.target.files[0]));
const drop = $("drop");
["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => e.dataTransfer.files[0] && handleFile(e.dataTransfer.files[0]));
$("jd").addEventListener("input", updateGo);
$("go").addEventListener("click", run);
$("dl-resume-docx").addEventListener("click", () => tailored && resumeDocx(tailored));
$("dl-resume-pdf").addEventListener("click", () => tailored && resumePdf(tailored));
$("dl-cl-docx").addEventListener("click", () => tailored && coverLetterDocx(withCover()));
$("dl-cl-pdf").addEventListener("click", () => tailored && coverLetterPdf(withCover()));
$("again").addEventListener("click", () => {
  $("jd").value = "";
  $("results").hidden = true;
  updateGo();
  $("input-card").scrollIntoView({ behavior: "smooth" });
  $("jd").focus();
});
