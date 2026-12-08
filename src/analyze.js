// Rule-based analysis that runs in the browser: keyword match and ATS checks.

const STOPWORDS = new Set(
  `a about above across after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each either etc few for from further had has have having he her here hers him his how i if in into is it its itself just least less like may me might more most must my no nor not now of off on once one only or other our ours out over own per please plus same she should so some such than that the their theirs them then there these they this those through to too under until up upon us very via was we well were what when where whether which while who whom whose why will with within without would yet you your yours
  ability able abilities across apply applicant applicants applications benefit benefits candidate candidates company competitive culture day days description duties employee employees employer employment environment equal etc excellent experience experienced expertise friendly full good great help high highly ideal including job join key level looking make many minimum new offer offers opportunity opportunities part people plus position preferred project projects provide qualification qualifications related required requirement requirements responsibilities responsibility responsible role salary seeking skill skills strong successful support team teams time type use using various will work working world year years based within ensure across other must strong`
    .split(/\s+/)
);

// Common hard and soft skills. Multi-word entries are matched as phrases.
const SKILLS = `
python java javascript typescript c++ c# golang rust ruby php swift kotlin scala matlab sql nosql html css react angular vue svelte next.js node.js express django flask spring .net laravel
aws azure gcp google cloud docker kubernetes terraform ansible jenkins git github gitlab ci/cd devops linux unix bash powershell
machine learning deep learning artificial intelligence ai nlp computer vision data science data analysis data analytics data visualization statistics big data etl data warehouse data engineering
tableau power bi excel microsoft excel google analytics looker snowflake databricks spark hadoop airflow pandas numpy tensorflow pytorch scikit-learn
postgresql mysql mongodb redis elasticsearch oracle sap salesforce hubspot jira confluence figma adobe photoshop illustrator indesign canva autocad solidworks
rest api apis graphql microservices agile scrum kanban waterfall lean six sigma pmp prince2 itil
project management product management program management stakeholder management change management risk management vendor management people management
budgeting forecasting financial analysis financial modeling financial reporting accounting audit auditing tax payroll bookkeeping ifrs gaap reconciliation accounts payable accounts receivable
marketing digital marketing content marketing social media seo sem ppc email marketing branding market research copywriting public relations
sales business development account management customer service customer success crm lead generation negotiation
recruitment talent acquisition onboarding employee relations human resources hr training and development performance management compensation
supply chain logistics procurement inventory management operations management quality assurance quality control qa testing test automation selenium cypress
cybersecurity information security network security penetration testing incident response compliance gdpr iso 27001 risk assessment
ux ui user experience user research wireframing prototyping design thinking
communication leadership teamwork problem solving critical thinking time management attention to detail collaboration presentation analytical
bahasa malaysia mandarin english
`
  .split("\n")
  .flatMap((line) => {
    // Keep known multi-word phrases together.
    const phrases = [];
    const multi = line.match(/(machine learning|deep learning|artificial intelligence|computer vision|data science|data analysis|data analytics|data visualization|big data|data warehouse|data engineering|power bi|microsoft excel|google analytics|google cloud|rest api|lean six sigma|six sigma|project management|product management|program management|stakeholder management|change management|risk management|vendor management|people management|financial analysis|financial modeling|financial reporting|accounts payable|accounts receivable|digital marketing|content marketing|social media|email marketing|market research|public relations|business development|account management|customer service|customer success|lead generation|talent acquisition|employee relations|human resources|training and development|performance management|supply chain|inventory management|operations management|quality assurance|quality control|test automation|information security|network security|penetration testing|incident response|iso 27001|risk assessment|user experience|user research|design thinking|problem solving|critical thinking|time management|attention to detail|adobe photoshop|bahasa malaysia)/g) || [];
    let rest = line;
    for (const p of multi) {
      phrases.push(p);
      rest = rest.replace(p, " ");
    }
    return phrases.concat(rest.split(/\s+/).filter(Boolean));
  });
const SKILL_SET = new Set(SKILLS);

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsTerm(haystackLower, term) {
  const re = new RegExp(`(^|[^a-z0-9+#])${escapeRe(term)}($|[^a-z0-9+#])`, "i");
  return re.test(haystackLower);
}

function words(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#./\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[.\-/]+|[.\-/]+$/g, ""))
    .filter(Boolean);
}

export function extractKeywords(jd) {
  const lower = jd.toLowerCase();
  const scores = new Map();
  const add = (term, weight) => scores.set(term, (scores.get(term) || 0) + weight);

  // 1. Known skills that appear in the job description.
  for (const skill of SKILL_SET) {
    if (skill.length < 2) continue;
    if (containsTerm(lower, skill)) add(skill, 3);
  }

  // 2. Acronyms and capitalised tool names, e.g. SQL, SAP, Power BI.
  const acronyms = jd.match(/\b[A-Z][A-Z0-9+#&]{1,7}\b/g) || [];
  for (const a of acronyms) {
    const t = a.toLowerCase();
    if (!STOPWORDS.has(t) && t.length >= 2 && !["i", "we", "us", "ok"].includes(t)) add(t, 1);
  }

  // 3. Frequent words and two-word phrases.
  const w = words(jd);
  const counts = new Map();
  for (let i = 0; i < w.length; i++) {
    const a = w[i];
    if (a.length > 2 && !STOPWORDS.has(a) && !/^\d+$/.test(a)) counts.set(a, (counts.get(a) || 0) + 1);
    const b = w[i + 1];
    if (b && a.length > 2 && b.length > 2 && !STOPWORDS.has(a) && !STOPWORDS.has(b) && !/\d/.test(a + b)) {
      const bi = `${a} ${b}`;
      counts.set(bi, (counts.get(bi) || 0) + 1);
    }
  }
  for (const [term, c] of counts) {
    if (c >= 2) add(term, Math.min(c, 4) * (term.includes(" ") ? 1.5 : 1));
  }

  // Drop single words that are fully covered by a chosen phrase with the same strength.
  const ranked = [...scores.entries()].sort((x, y) => y[1] - x[1]);
  const chosen = [];
  for (const [term, score] of ranked) {
    if (chosen.length >= 30) break;
    if (chosen.some((c) => c.term.includes(" ") && c.term.split(" ").includes(term) && c.score >= score)) continue;
    chosen.push({ term, score });
  }
  return chosen;
}

export function matchKeywords(resumeText, keywords) {
  const lower = resumeText.toLowerCase();
  const matched = [];
  const missing = [];
  let total = 0;
  let got = 0;
  for (const k of keywords) {
    total += k.score;
    if (containsTerm(lower, k.term)) {
      matched.push(k.term);
      got += k.score;
    } else {
      missing.push(k.term);
    }
  }
  return { matched, missing, score: total ? Math.round((got / total) * 100) : 0 };
}

const SECTION_PATTERNS = {
  Experience: /^\s*(work\s+experience|professional\s+experience|experience|employment(\s+history)?|work\s+history|career\s+history)\s*:?\s*$/im,
  Education: /^\s*(education|academic\s+(background|qualifications)|qualifications)\s*:?\s*$/im,
  Skills: /^\s*((technical\s+|core\s+|key\s+)?skills|competencies|core\s+competencies|technical\s+proficiencies)\s*:?\s*$/im,
};

export function atsChecks(info) {
  const text = info.text || "";
  const wordCount = words(text).length;
  const checks = [];
  const push = (ok, title, detail) => checks.push({ ok, title, detail });

  push(
    text.length >= 400,
    "Text can be read by ATS",
    text.length >= 400
      ? "We could read the text in your file, so an ATS can too."
      : "Very little text could be read. If your resume is a scanned image or a design export, an ATS may see it as blank."
  );

  push(/[\w.+-]+@[\w-]+\.[\w.]+/.test(text), "Email address", "ATS and recruiters need an email address in plain text near the top.");
  push(/(\+?\d[\d\s().-]{7,}\d)/.test(text), "Phone number", "Include a phone number in plain text.");

  for (const [name, re] of Object.entries(SECTION_PATTERNS)) {
    push(re.test(text), `"${name}" section heading`, `Use a standard heading such as "${name}" so the ATS can find this section.`);
  }

  push(
    wordCount >= 250 && wordCount <= 1100,
    "Length",
    `About ${wordCount} words. ${wordCount < 250 ? "This is short; add detail on your achievements." : wordCount > 1100 ? "This is long; aim for one to two pages." : "A good length."}`
  );

  if (info.pages) push(info.pages <= 2, "Page count", `${info.pages} page${info.pages > 1 ? "s" : ""}. One to two pages works best for most roles.`);
  if (info.hasTables !== undefined)
    push(!info.hasTables, "No tables", info.hasTables ? "Your Word file uses tables. Many ATS read tables out of order." : "No tables found.");

  const icons = (text.match(/[-☀-➿\u{1F300}-\u{1FAFF}]/gu) || []).length;
  push(icons === 0, "No icons or special symbols", icons ? `Found ${icons} icon or symbol characters. ATS may turn these into garbage text.` : "No icons found.");

  // Count numbers in achievement lines, ignoring contact lines and years.
  const numbers = text
    .split("\n")
    .filter((l) => !/@|\+?\d[\d\s().-]{7,}\d/.test(l))
    .flatMap((l) => l.match(/\b\d+(\.\d+)?\s?(%|k\b|m\b)?/g) || [])
    .filter((n) => !/^(19|20)\d\d$/.test(n.trim())).length;
  push(numbers >= 3, "Measurable achievements", numbers >= 3 ? `Found ${numbers} measurable results.` : "Add numbers to your achievements (for example, cut costs by 15%).");

  return checks;
}
