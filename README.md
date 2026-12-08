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
| Rewriting bullets and the cover letter | Cloudflare Worker calling Workers AI (Gemma 4 26B) | `worker/tailor.js` |
| Word and PDF downloads | Browser | `src/export.js` |

## Run locally

```bash
npm install
npx wrangler login   # free Cloudflare account; Workers AI runs on your account
npm run preview      # builds, then serves site + API at http://localhost:8787
```

## Deploy free on Cloudflare (Workers)

1. In the Cloudflare dashboard go to **Workers & Pages > Create > Import a repository**, pick this repository, and set:
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
   - Root directory: leave empty
   - Build variable: `NODE_VERSION` = `22`
2. Deploy. `wrangler.toml` sets up the website files, the free Workers AI binding (`AI`) and the model. No API key or card is needed. The app is live at `https://resume-tailor.<your-subdomain>.workers.dev`.
3. **Visitor analytics:** go to **Analytics & Logs > Web Analytics > Add a site**, enter the workers.dev address, and copy the snippet's token. Send it to the developer (or paste the snippet before `</body>` in `index.html`). It's free and cookie-less, and shows visits, countries, referrers (where people came from) and devices.
4. **Optional: limit abuse (needs your own domain on Cloudflare).** Under the domain's **Security > WAF > Rate limiting rules**, add a free rule for `/api/tailor`, for example 5 requests per minute per IP.

Every push to `main` redeploys automatically.

## Cost: free

Everything runs on Cloudflare's free plan:

- Workers hosting (100,000 requests a day on the free plan): free.
- Workers AI: 10,000 free "neurons" a day, reset at midnight UTC. With `@cf/google/gemma-4-26b-a4b-it`, one tailoring run (with the model's thinking switched off) uses roughly 35 to 80 neurons (a short sample used 34), so **about 120 to 250 tailored resumes a day** for free. After that, users see a friendly "try again tomorrow" message; the keyword score and ATS check still work because they run in the browser.
- Web Analytics: free.

On the free plan Cloudflare doesn't bill you; requests over the allowance simply fail until the reset. To change the model, edit `AI_MODEL` in `wrangler.toml` (check it is marked as available on the free plan in Cloudflare's Workers AI pricing page).

## Known limits

- Scanned or image-only PDFs can't be read (the app warns the user; ATS systems can't read them either).
- Old `.doc` files aren't supported; save as `.docx` or PDF.
- The PDF export uses a standard font that covers Latin scripts. For Chinese, Tamil or other scripts, use the Word download.
