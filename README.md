# Resume Tailor

Upload a resume, paste a job description, and get:

- a keyword match score (before and after tailoring)
- missing keywords and an ATS check (headings, contact details, length, tables, icons, measurable results)
- a tailored, ATS-friendly resume to download as Word or PDF
- a list of what changed and why
- a cover letter, editable before download

Nothing is stored. The file is read in the browser; only the text is sent once to a free Cloudflare Workers AI model (via `/api/tailor`) to write the tailored version, and the result goes straight back to the browser.

## How it works

| Part | Where it runs | Files |
| --- | --- | --- |
| Reading PDF / Word files | Browser | `src/parse.js` |
| Keyword match and ATS checks (rule-based, no AI) | Browser | `src/analyze.js` |
| Rewriting bullets and the cover letter | Cloudflare Pages Function calling Workers AI (Gemma 4 26B) | `functions/api/tailor.js` |
| Word and PDF downloads | Browser | `src/export.js` |

## Run locally

```bash
npm install
npx wrangler login   # free Cloudflare account; Workers AI runs on your account
npm run preview      # builds, then serves site + API at http://localhost:8788
```

## Deploy free on Cloudflare Pages

1. **Create the Pages project.** In the Cloudflare dashboard go to **Workers & Pages > Create > Pages > Connect to Git**, choose this repository, then set:
   - Framework preset: `None`
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable: `NODE_VERSION` = `22`
2. **Check the AI binding.** `wrangler.toml` already connects Workers AI as `AI`. In the project's **Settings > Bindings**, confirm a **Workers AI** binding named `AI` is listed (add it there if not), then redeploy. No API key or card is needed.
3. **Turn on visitor analytics.** In the project's **Metrics** tab, enable **Web Analytics**. It's free and cookie-less, and shows visits, unique visitors, countries, referrers (where people came from) and devices.
4. **Optional: limit abuse (needs your own domain on Cloudflare).** Under the domain's **Security > WAF > Rate limiting rules**, add a free rule for `/api/tailor`, for example 5 requests per minute per IP.

Every push to `main` redeploys automatically.

## Cost: free

Everything runs on Cloudflare's free plan:

- Pages hosting and Functions: free.
- Workers AI: 10,000 free "neurons" a day, reset at midnight UTC. With `@cf/google/gemma-4-26b-a4b-it`, one tailoring run (about 5,000 tokens in, 3,500 out) uses roughly 140 neurons, so **about 70 tailored resumes a day** for free. After that, users see a friendly "try again tomorrow" message; the keyword score and ATS check still work because they run in the browser.
- Web Analytics: free.

On the free plan Cloudflare doesn't bill you; requests over the allowance simply fail until the reset. To change the model, edit `AI_MODEL` in `wrangler.toml` (check it is marked as available on the free plan in Cloudflare's Workers AI pricing page).

## Known limits

- Scanned or image-only PDFs can't be read (the app warns the user; ATS systems can't read them either).
- Old `.doc` files aren't supported; save as `.docx` or PDF.
- The PDF export uses a standard font that covers Latin scripts. For Chinese, Tamil or other scripts, use the Word download.
