// Handler for POST /api/tailor (called from worker/index.js)
// Receives resume text + job description, asks a free Cloudflare Workers AI model
// to tailor it, and returns JSON. Nothing is stored: the request is processed in
// memory and discarded.
import { z } from "zod";

const DEFAULT_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const MAX_RESUME_CHARS = 20000;
const MAX_JD_CHARS = 12000;

// Lenient schema: missing fields become empty, so a slightly imperfect reply still works.
const str = z.string().catch("");
const strArr = z.array(z.string()).catch([]);
const TailoredResume = z.object({
  name: str,
  contact: z.object({ email: str, phone: str, location: str, links: strArr }).catch({ email: "", phone: "", location: "", links: [] }),
  headline: str,
  summary: str,
  skills: strArr,
  experience: z.array(z.object({ title: str, company: str, location: str, dates: str, bullets: strArr })).catch([]),
  education: z.array(z.object({ degree: str, school: str, dates: str, details: str })).catch([]),
  projects: z.array(z.object({ name: str, bullets: strArr })).catch([]),
  certifications: strArr,
  other_sections: z.array(z.object({ heading: str, items: strArr })).catch([]),
  changes: z.array(z.object({ section: str, change: str, reason: str })).catch([]),
  keywords_added: strArr,
  keywords_not_supported: strArr,
  cover_letter: str,
});

const SHAPE = `{
  "name": "", "contact": {"email": "", "phone": "", "location": "", "links": [""]},
  "headline": "", "summary": "", "skills": [""],
  "experience": [{"title": "", "company": "", "location": "", "dates": "", "bullets": [""]}],
  "education": [{"degree": "", "school": "", "dates": "", "details": ""}],
  "projects": [{"name": "", "bullets": [""]}],
  "certifications": [""],
  "other_sections": [{"heading": "", "items": [""]}],
  "changes": [{"section": "", "change": "", "reason": ""}],
  "keywords_added": [""], "keywords_not_supported": [""],
  "cover_letter": ""
}`;

const SYSTEM = `You are an expert resume writer and recruiter who tailors resumes to job descriptions so they pass Applicant Tracking Systems (ATS) and read well to humans.

Rules you must follow:
- Be truthful. Never invent employers, job titles, dates, degrees, certifications, tools, numbers or achievements that are not in the original resume. You may rephrase, reorder, merge and emphasise what is there.
- Work in job-description keywords only where the original resume genuinely supports them. List keywords you could not support honestly in keywords_not_supported.
- Write bullets as strong, concise achievement statements starting with an action verb. Keep existing numbers; do not make new ones up.
- Order skills and bullets so the most relevant to the job come first.
- Plain text only inside values: no emojis, no markdown, no tables.
- Keep dates exactly as written in the original.
- Use "" or [] for anything not present in the original resume.
- In changes, explain each meaningful edit with one short sentence for change and one for reason.
- cover_letter: plain text, 250 to 350 words, paragraphs separated by a blank line, starting "Dear Hiring Manager," unless a name is given in the job description, signed with the candidate's name. Base it only on facts from the resume.
- Write in the same language as the original resume.

Reply with ONE JSON object only, no commentary and no code fences, exactly in this shape:
${SHAPE}`;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// Pull the model's text out of the different response shapes Workers AI can return.
function replyText(res) {
  if (!res) return "";
  if (typeof res === "string") return res;
  if (typeof res.response === "string") return res.response;
  if (res.response && typeof res.response === "object") return JSON.stringify(res.response);
  const msg = res.choices?.[0]?.message;
  if (msg) return typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content ?? "");
  return "";
}

function parseReply(text) {
  let t = (text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  t = t.slice(start, end + 1);
  try {
    const parsed = TailoredResume.safeParse(JSON.parse(t));
    if (!parsed.success) return null;
    const r = parsed.data;
    // A usable result needs at least some resume content.
    if (!r.name && !r.experience.length && !r.summary) return null;
    return r;
  } catch {
    return null;
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.AI) {
    return json({ error: "The AI service isn't connected yet. Please contact the site owner." }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const resume = typeof body.resume === "string" ? body.resume.trim() : "";
  const jd = typeof body.jobDescription === "string" ? body.jobDescription.trim() : "";
  const missing = Array.isArray(body.missingKeywords)
    ? body.missingKeywords.filter((k) => typeof k === "string").slice(0, 40)
    : [];

  if (resume.length < 200) return json({ error: "The resume text is too short to tailor." }, 400);
  if (jd.length < 100) return json({ error: "Please paste the full job description." }, 400);
  if (resume.length > MAX_RESUME_CHARS) return json({ error: "The resume is too long. Please upload a resume of about 5 pages or less." }, 413);
  if (jd.length > MAX_JD_CHARS) return json({ error: "The job description is too long. Please paste only the main part." }, 413);

  const messages = [
    { role: "system", content: SYSTEM },
    {
      role: "user",
      content: `<job_description>\n${jd}\n</job_description>\n\n<original_resume>\n${resume}\n</original_resume>\n\n<keywords_missing_from_resume>\n${missing.join(", ")}\n</keywords_missing_from_resume>\n\nTailor this resume to the job description following the rules, write the cover letter, and reply with the JSON object only.`,
    },
  ];
  const model = env.AI_MODEL || DEFAULT_MODEL;

  // Try JSON mode first; if the model rejects it, ask again with the prompt alone.
  // Thinking is switched off: this task needs fast writing, not long reasoning.
  const base = { messages, max_tokens: 5000, temperature: 0.3, chat_template_kwargs: { enable_thinking: false } };
  const attempts = [base, { ...base, response_format: { type: "json_object" } }];
  const started = Date.now();
  let lastError = null;
  for (const [i, opts] of attempts.entries()) {
    try {
      const res = await env.AI.run(model, opts);
      const result = parseReply(replyText(res));
      console.log(`tailor attempt ${i + 1}: ${Date.now() - started} ms, ${result ? "ok" : "unparseable"}, usage ${JSON.stringify(res?.usage || {})}`);
      if (result) return json({ result, meta: { ms: Date.now() - started, attempt: i + 1, usage: res?.usage || null } });
      lastError = new Error("unparseable");
    } catch (e) {
      lastError = e;
      const msg = String(e?.message || e);
      // Daily free allowance used up, or capacity problems: no point retrying now.
      if (/4006|daily free allocation|free allocation/i.test(msg)) {
        return json({ error: "Today's free AI allowance has been used up. It resets every day at midnight UTC (8 AM in Malaysia). Please try again then." }, 429);
      }
      if (/3040|capacity|429/i.test(msg)) {
        return json({ error: "The free AI service is busy right now. Please try again in a minute." }, 503);
      }
    }
  }
  console.log("tailor failed:", String(lastError?.message || lastError).slice(0, 300));
  return json({ error: "The AI couldn't produce a result this time. Please try again." }, 502);
}
