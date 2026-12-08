// Cloudflare Pages Function: POST /api/tailor
// Receives resume text + job description, asks Claude to tailor it, returns JSON.
// Nothing is stored: the request is processed in memory and discarded.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

const MAX_RESUME_CHARS = 25000;
const MAX_JD_CHARS = 15000;

const TailoredResume = z.object({
  name: z.string(),
  contact: z.object({
    email: z.string(),
    phone: z.string(),
    location: z.string(),
    links: z.array(z.string()),
  }),
  headline: z.string(),
  summary: z.string(),
  skills: z.array(z.string()),
  experience: z.array(
    z.object({
      title: z.string(),
      company: z.string(),
      location: z.string(),
      dates: z.string(),
      bullets: z.array(z.string()),
    })
  ),
  education: z.array(
    z.object({
      degree: z.string(),
      school: z.string(),
      dates: z.string(),
      details: z.string(),
    })
  ),
  projects: z.array(
    z.object({
      name: z.string(),
      bullets: z.array(z.string()),
    })
  ),
  certifications: z.array(z.string()),
  other_sections: z.array(
    z.object({
      heading: z.string(),
      items: z.array(z.string()),
    })
  ),
  changes: z.array(
    z.object({
      section: z.string(),
      change: z.string(),
      reason: z.string(),
    })
  ),
  keywords_added: z.array(z.string()),
  keywords_not_supported: z.array(z.string()),
  cover_letter: z.string(),
});

const SYSTEM = `You are an expert resume writer and recruiter who tailors resumes to job descriptions so they pass Applicant Tracking Systems (ATS) and read well to humans.

Rules you must follow:
- Be truthful. Never invent employers, job titles, dates, degrees, certifications, tools, numbers or achievements that are not in the original resume. You may rephrase, reorder, merge and emphasise what is there.
- Work in job-description keywords only where the original resume genuinely supports them. List keywords you could not support honestly in keywords_not_supported.
- Write bullets as strong, concise achievement statements starting with an action verb. Keep existing numbers; do not make new ones up.
- Order skills and bullets so the most relevant to the job come first. Drop clearly irrelevant filler only if the resume is long.
- Use plain text only: no emojis, no special symbols, no markdown, no tables.
- Keep dates exactly as written in the original.
- Use empty strings or empty arrays for anything not present in the original resume.
- In changes, explain each meaningful edit in one short sentence each for change and reason.
- Write the cover_letter in plain text, 250 to 350 words, addressed "Dear Hiring Manager," unless a name is given in the job description, signed with the candidate's name. Base it only on facts from the resume.
- Write in the same language as the original resume.`;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) {
    return json({ error: "The server is missing its AI key. Please contact the site owner." }, 500);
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
  if (resume.length > MAX_RESUME_CHARS) return json({ error: "The resume is too long. Please upload a resume under about 8 pages." }, 413);
  if (jd.length > MAX_JD_CHARS) return json({ error: "The job description is too long. Please paste only the main part." }, 413);

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  try {
    const response = await client.messages.parse({
      model: env.CLAUDE_MODEL || "claude-haiku-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `<job_description>\n${jd}\n</job_description>\n\n<original_resume>\n${resume}\n</original_resume>\n\n<keywords_missing_from_resume>\n${missing.join(", ")}\n</keywords_missing_from_resume>\n\nTailor this resume to the job description following the rules, and write the cover letter.`,
        },
      ],
      output_config: { format: zodOutputFormat(TailoredResume) },
    });

    if (response.stop_reason === "refusal") {
      return json({ error: "The AI could not process this resume. Please check the content and try again." }, 422);
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return json({ error: "The result was incomplete. Please try again, or shorten the resume." }, 502);
    }
    return json({ result: response.parsed_output });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return json({ error: "Too many people are using the app right now. Please try again in a minute." }, 429);
    }
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      return json({ error: "The AI service is not configured correctly. Please contact the site owner." }, 500);
    }
    if (error instanceof Anthropic.BadRequestError) {
      // Usually a spend limit or credit balance problem on the owner's account.
      return json({ error: "The free tailoring quota for this month may be used up. Please try again later." }, 503);
    }
    if (error instanceof Anthropic.APIError) {
      return json({ error: "The AI service is busy. Please try again shortly." }, 503);
    }
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}
