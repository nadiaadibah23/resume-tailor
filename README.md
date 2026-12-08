# Resume Tailor

Upload a resume, paste a job description, and get:

- a keyword match score (before and after tailoring)
- missing keywords and an ATS check (headings, contact details, length, tables, icons, measurable results)
- a tailored, ATS-friendly resume to download as Word or PDF
- a list of what changed and why
- a cover letter, editable before download

Nothing is stored. The file is read in the browser; only the text is sent once to Claude (via `/api/tailor`) to write the tailored version, and the result goes straight back to the browser.

## How it works

| Part | Where it runs | Files |
| --- | --- | --- |
| Reading PDF / Word files | Browser | `src/parse.js` |
| Keyword match and ATS checks (rule-based, no AI) | Browser | `src/analyze.js` |
| Rewriting bullets and the cover letter | Cloudflare Pages Function calling Claude Haiku 5.5 | `functions/api/tailor.js` |
| Word and PDF downloads | Browser | `src/export.js` |

## Run locally

```bash
npm install
echo "ANTHROPIC_API_KEY=sk-ant-..." > .dev.vars   # never commit this file
npm run preview    # builds, then serves site + API at http://localhost:8788
```

## Deploy free on Cloudflare Pages

1. **Get a Claude API key.** Sign in at https://console.anthropic.com, add credit (US$5 is plenty to start), create an API key, and under **Settings > Limits** set a **monthly spend limit** (for example US$5) so the bill can never go above it.
2. **Create the Pages project.** In the Cloudflare dashboard go to **Workers & Pages > Create > Pages > Connect to Git**, choose this repository, then set:
   - Framework preset: `None`
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable: `NODE_VERSION` = `22`
3. **Add the key as a secret.** In the project's **Settings > Variables and Secrets**, add `ANTHROPIC_API_KEY` as an **encrypted** secret for Production. Then redeploy.
4. **Turn on visitor analytics.** In the project's **Metrics** tab, enable **Web Analytics**. It's free and cookie-less, and shows visits, unique visitors, countries, referrers (where people came from) and devices.
5. **Optional: limit abuse.** Under your Cloudflare zone's **Security > WAF > Rate limiting rules**, add a free rule for `/api/tailor`, for example 5 requests per minute per IP.

Every push to `main` redeploys automatically.

## Cost

Claude Haiku 5.5 costs US$0.10 per million input tokens and US$0.50 per million output tokens. One tailoring run is roughly 5,000 tokens in and 4,000 out, so about US$0.0025 (a quarter of a US cent). The model can be changed with the `CLAUDE_MODEL` variable in `wrangler.toml`.

## Known limits

- Scanned or image-only PDFs can't be read (the app warns the user; ATS systems can't read them either).
- Old `.doc` files aren't supported; save as `.docx` or PDF.
- The PDF export uses a standard font that covers Latin scripts. For Chinese, Tamil or other scripts, use the Word download.
