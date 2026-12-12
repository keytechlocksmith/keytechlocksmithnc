// Weekly SEO blog post generator for keytechlocksmithnc.com (static GitHub Pages site).
//
//   node tools/blog/generate.mjs              -> write a new post with Claude and update the site
//   node tools/blog/generate.mjs --from x.json -> render a post from a saved draft (no API call)
//   node tools/blog/generate.mjs --rebuild    -> only rebuild blog index, post cards and sitemap
//
// Needs ANTHROPIC_API_KEY in the environment for the default mode.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const SITE = "https://keytechlocksmithnc.com";
const BRAND = "Key Tech Locksmith";
const PHONE = "(415) 827-2539";
const TEL = "tel:4158272539";
const UP = `${SITE}/wp-content/uploads/`;
const TEMPLATE_POST = "2024/01/locksmith-help-you-emergency/index.html";
const MODEL = "claude-opus-5-5";

const args = process.argv.slice(2);
const readJSON = (p) => JSON.parse(fs.readFileSync(path.join(HERE, p), "utf8"));
const writeJSON = (p, v) => fs.writeFileSync(path.join(HERE, p), JSON.stringify(v, null, 2) + "\n");
const readSite = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const writeSite = (p, s) => {
  fs.mkdirSync(path.dirname(path.join(ROOT, p)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, p), s);
};

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const stripTags = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const decode = (s) =>
  s.replace(/&#8217;|&#039;|&#39;/g, "'").replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/&#8211;|&#8212;/g, "-").replace(/&nbsp;/g, " ").replace(/&hellip;/g, "...");
const slugify = (s) =>
  s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/, "");
const words = (html) => stripTags(html).split(" ").filter(Boolean).length;

// ---------------------------------------------------------------- site facts
function linkTargets() {
  const out = [];
  for (const dir of ["services", "service-areas"]) {
    for (const d of fs.readdirSync(path.join(ROOT, dir))) {
      const f = path.join(ROOT, dir, d, "index.html");
      if (!fs.existsSync(f)) continue;
      const t = (fs.readFileSync(f, "utf8").match(/<title>([^<]*)<\/title>/) || [])[1] || "";
      if (!t || /Redirecting/i.test(t)) continue;
      out.push({ path: `/${dir}/${d}/`, title: decode(t.replace(/\s*[-|]\s*Key ?Tech Locksmith.*$/i, "")).trim() });
    }
  }
  out.push({ path: "/contact-us/", title: "Contact Us / Request a Free Quote" });
  out.push({ path: "/about-us/", title: "About KeyTech Locksmith" });
  out.push({ path: "/services/", title: "All Locksmith Services" });
  out.push({ path: "/service-areas/", title: "All Service Areas" });
  return out;
}

function legacyExamples() {
  return ["2024/01/locksmith-help-you-emergency/index.html", "2024/01/smart-choice-home-and-business-security/index.html"]
    .map((p) => {
      const h = readSite(p);
      const m = h.match(/<div class="page-content">([\s\S]*?)<\/main>/);
      return decode(stripTags((m ? m[1] : "").replace(/<\/(p|h2|h3|li)>/g, "\n"))).split(" ").slice(0, 900).join(" ");
    });
}

// ---------------------------------------------------------------- the model call
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["primary_keyword", "seo_title", "h1", "slug", "meta_description", "excerpt", "image_alt", "body_html", "faqs"],
  properties: {
    primary_keyword: { type: "string" },
    seo_title: { type: "string", description: "Title tag without the brand, 45-58 characters, primary keyword near the start" },
    h1: { type: "string", description: "On-page headline, may be a little longer and more conversational than seo_title" },
    slug: { type: "string", description: "3-6 lowercase words joined by hyphens, contains the main keyword words, no stop words, no year" },
    meta_description: { type: "string", description: "140-155 characters, includes the keyword and a call to action" },
    excerpt: { type: "string", description: "1-2 sentence teaser for blog cards, under 200 characters" },
    image_alt: { type: "string", description: "Alt text for the featured photo, describes a locksmith scene and includes the keyword naturally" },
    body_html: { type: "string" },
    faqs: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question", "answer"],
        properties: { question: { type: "string" }, answer: { type: "string" } },
      },
    },
  },
};

function buildPrompt(topic, posts, targets, examples, issues) {
  const existing = posts.map((p) => `- ${p.title} (${SITE}${p.path}) [keyword: ${p.keyword}]`).join("\n");
  const links = targets.map((t) => `- ${t.path} : ${t.title}`).join("\n");
  const brief = topic
    ? `PRIMARY KEYWORD: ${topic.keyword}\nANGLE: ${topic.angle}\nMOST RELEVANT PAGE TO LINK: ${topic.service}`
    : `Every planned topic is used. Choose a NEW topic yourself: a long-tail question real people in the Charlotte, NC area search about locks, keys, lockouts, car keys, safes or home/business security, that none of the existing posts already targets. Pick the most relevant service page to link.`;

  const system = `You are the senior SEO content writer for KeyTech Locksmith (brand name on the site: "${BRAND}"), a mobile locksmith based in Charlotte, North Carolina.

FACTS YOU MAY USE (and nothing else about the business):
- Services: house lockouts, car lockouts, locked keys in car, car keys and key fobs, automotive locksmith, lock change, lock rekeying, residential locksmith, commercial locksmith, safe lockouts, smart locks, keypad locks, key duplication, access control support.
- Service area: Charlotte NC and nearby: Concord, Cornelius, Davidson, Denver NC, Gastonia, Harrisburg, Huntersville, Kannapolis, Matthews, Mint Hill, Monroe, Mooresville, Pineville, and Rock Hill SC.
- Phone: ${PHONE}. Free quotes through the contact page (/contact-us/).
- The website states: fully licensed and insured, fast response, certified technicians, warranty protected.

HONESTY RULES (strict, a post that breaks one is rejected):
- Do not invent statistics, percentages, surveys, studies, "industry data", or quotes from organizations or people.
- Do not state prices, price ranges, dollar amounts, or exact arrival/response times.
- Do not promise 24/7 service, guarantees, or anything not in the facts above.
- Do not invent customer stories, reviews, names, or specific past jobs.
- Do not give legal advice; for rules about rentals or law, tell readers to check their lease and North Carolina law.
- Never explain how to defeat or bypass a lock in a way that would help a burglar; describe professional methods only in general terms.
- Local details must be real and general (well-known Charlotte areas such as Uptown, South End, NoDa, Ballantyne, Plaza Midwood, Myers Park, University City, Lake Norman, I-77, I-85, I-485, hot humid summers). If unsure, leave it out.

SEO RULES:
- Search intent first: answer the main question in plain words in the first 2-3 sentences (this is the featured-snippet paragraph), and use the primary keyword in the first 100 words.
- 1,500 to 2,000 words in body_html. Use 5-8 <h2> sections with question-style or keyword-rich headings, <h3> where useful, short paragraphs (2-4 sentences), at least one <ul> or <ol> checklist or step list.
- Use the primary keyword naturally 3-6 times in total and related terms and synonyms; never stuff keywords.
- 3 to 6 internal links using ONLY paths from the allowed list, with descriptive anchor text (never "click here"). Link the most relevant service page early. No external links.
- The last <h2> is a short local call to action that mentions calling ${PHONE} or requesting a free quote at /contact-us/.
- Do NOT put the FAQ in body_html; give 4-6 FAQs separately in "faqs" (questions people actually type into Google, answers 40-80 words, plain text).
- Write for homeowners, drivers and business owners: helpful, practical, calm, trustworthy, second person ("you"), American English. Sound like an experienced local locksmith, not a robot. Avoid filler like "in today's fast-paced world", "delve", "navigate the complexities", "look no further", "unlock the secrets".

HTML RULES for body_html: only <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>, <a href="/...">. No attributes other than href. Do not include the H1, images, tables, or the FAQ.`;

  const user = `Write this week's blog post.

${brief}

EXISTING POSTS (do not repeat their topic or angle; you may link to one if truly relevant):
${existing}

ALLOWED INTERNAL LINK PATHS:
${links}

STYLE INSPIRATION: two earlier posts from this blog. Keep their friendly, local, reassuring tone and long-form structure, but write tighter and more practical, and do NOT copy their invented statistics.
--- Example 1 ---
${examples[0]}
--- Example 2 ---
${examples[1]}
${issues.length ? `\nYOUR PREVIOUS DRAFT WAS REJECTED. Fix these problems:\n- ${issues.join("\n- ")}\n` : ""}`;
  return { system, user };
}

async function askClaude(prompt) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 32000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } },
    system: prompt.system,
    messages: [{ role: "user", content: prompt.user }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error("Model declined the request");
  if (msg.stop_reason === "max_tokens") throw new Error("Output was cut off (max_tokens)");
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  console.log(`usage: in=${msg.usage.input_tokens} out=${msg.usage.output_tokens}`);
  return JSON.parse(text);
}

// ---------------------------------------------------------------- checking a draft
function cleanBody(html, allowedPaths) {
  let h = html.replace(/<!--[\s\S]*?-->/g, "");
  // drop any tag that is not allowed (keep its text)
  h = h.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (m, tag, attrs) => {
    tag = tag.toLowerCase();
    const close = m.startsWith("</");
    if (!["h2", "h3", "p", "ul", "ol", "li", "strong", "em", "a"].includes(tag)) return "";
    if (close) return `</${tag}>`;
    if (tag !== "a") return `<${tag}>`;
    const href = (attrs.match(/href\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
    return `<a href="${href}">`;
  });
  // normalise links; unwrap any link that is not a real page on this site
  let unwrapped = 0;
  h = h.replace(/<a href="([^"]*)">([\s\S]*?)<\/a>/g, (m, href, text) => {
    let p = href.replace(SITE, "").split("#")[0];
    if (p && !p.endsWith("/") && !p.includes(".")) p += "/";
    if (href.startsWith("tel:")) return `<a href="${TEL}">${text}</a>`;
    if (allowedPaths.has(p)) return `<a href="${SITE}${p}">${text}</a>`;
    unwrapped++;
    return text;
  });
  return { html: h.trim(), unwrapped };
}

function review(d, topic, allowedPaths) {
  const issues = [];
  const { html, unwrapped } = cleanBody(d.body_html || "", allowedPaths);
  d.body_html = html;
  const n = words(html);
  const text = stripTags(html) + " " + d.faqs.map((f) => f.question + " " + f.answer).join(" ");
  if (n < 1300) issues.push(`body_html has only ${n} words; it must be 1,500-2,000 words`);
  if (n > 2600) issues.push(`body_html has ${n} words; keep it to 1,500-2,000 words`);
  const h2 = (html.match(/<h2>/g) || []).length;
  if (h2 < 4) issues.push(`only ${h2} <h2> sections; use 5-8`);
  if (!/<(ul|ol)>/.test(html)) issues.push("add at least one bulleted or numbered list");
  const links = (html.match(/<a href="https:\/\/keytechlocksmithnc\.com\//g) || []).length;
  if (links < 3) issues.push(`only ${links} valid internal links; use 3-6 links from the allowed list`);
  if (unwrapped) issues.push(`${unwrapped} link(s) pointed to pages that are not on the allowed list`);
  if (/\$\s?\d|\d+\s?(%|percent)|according to (a|the|recent)|survey|study (shows|found)|statistic/i.test(text))
    issues.push("remove prices, percentages, surveys, studies and statistics (honesty rules)");
  if (/24\s*\/\s*7|24 hours a day|guarantee/i.test(text)) issues.push("do not promise 24/7 service or guarantees");
  if (d.faqs.length < 4) issues.push("give 4-6 FAQs");
  if (d.seo_title.length > 62 || d.seo_title.length < 30) issues.push(`seo_title is ${d.seo_title.length} characters; make it 45-58`);
  if (d.meta_description.length > 160 || d.meta_description.length < 110)
    issues.push(`meta_description is ${d.meta_description.length} characters; make it 140-155`);
  return issues;
}

// ---------------------------------------------------------------- choosing an image
function pickImage(category, posts, pool) {
  const recent = posts.slice(-4).map((p) => p.image);
  const uses = (k) => posts.filter((p) => p.image === k).length;
  let keys = Object.keys(pool).filter((k) => !k.startsWith("_") && pool[k].tags.includes(category));
  if (!keys.length) keys = Object.keys(pool).filter((k) => !k.startsWith("_") && pool[k].tags.includes("general"));
  const fresh = keys.filter((k) => !recent.includes(k));
  if (fresh.length) keys = fresh;
  keys.sort((a, b) => uses(a) - uses(b));
  return keys[0];
}

// ---------------------------------------------------------------- rendering
const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/New_York" });

function decorateBody(html) {
  const toc = [];
  const used = new Set();
  html = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (m, inner) => {
    let id = slugify(stripTags(inner)).slice(0, 50) || "section";
    while (used.has(id)) id += "-2";
    used.add(id);
    toc.push({ id, text: stripTags(inner) });
    return `<h2 class="wp-block-heading" id="${id}">${inner}</h2>`;
  });
  html = html.replace(/<h3>/g, '<h3 class="wp-block-heading">').replace(/<ul>/g, '<ul class="wp-block-list">').replace(/<ol>/g, '<ol class="wp-block-list">');
  return { html, toc };
}

const POST_CSS = `<style id="kt-post-css">
body .page-header .entry-title{color:#002F84!important;font-size:2.4em;line-height:1.2;margin:10px auto 0}
body .kt-post{font-size:17px;line-height:1.75;color:#333}
body .kt-post h2{color:#002F84!important;margin:1.8em 0 .6em;font-size:1.75em!important;line-height:1.25}
body .kt-post h3{color:#1148AD!important;margin:1.4em 0 .5em;font-size:1.3em!important;line-height:1.3}
body .kt-post p a,body .kt-post li a,body .kt-related a,body .kt-toc a{color:#1148AD!important}
body .kt-post p a,body .kt-post li a{text-decoration:underline}
body .kt-post ul,body .kt-post ol{margin:0 0 1.2em}
body .kt-post li{margin-bottom:.35em}
body .kt-post figure{margin:0 0 1.2em}
body .kt-post figure img{width:100%;height:auto;max-height:520px;object-fit:cover;border-radius:10px}
body .kt-meta{color:#666;font-size:14px;margin:0 0 1.2em}
body .kt-toc{background:#F4F7FD;border-left:4px solid #1148AD;border-radius:8px;padding:16px 22px;margin:1.5em 0}
body .kt-toc strong{display:block;margin-bottom:6px;color:#002F84}
body .kt-toc ol{margin:0;padding-left:20px}
body .kt-toc a{text-decoration:none}
body .kt-cta{background:#002F84;color:#fff;border-radius:12px;padding:26px 28px;margin:2.2em 0;text-align:center}
body .kt-cta h2{color:#fff!important;margin:0 0 .4em!important}
body .kt-cta p{margin:.3em 0 1em;color:#e8eefc}
body .kt-cta a.kt-btn{display:inline-block;background:#E0243C;color:#fff!important;text-decoration:none!important;font-weight:700;padding:12px 26px;border-radius:6px;margin:4px}
body .kt-cta a.kt-btn.alt{background:#fff;color:#002F84!important}
body .kt-related ul{padding-left:20px}
@media(max-width:767px){body .page-header .entry-title{font-size:1.8em}body .kt-post h2{font-size:1.45em!important}}
</style>`;

function renderPost(post, d, img, related) {
  const tpl = readSite(TEMPLATE_POST);
  const url = SITE + post.path;
  const full = UP + img.full[0];
  const large = img.large;
  const titleTag = (d.seo_title + " - " + BRAND).length <= 65 ? `${d.seo_title} - ${BRAND}` : d.seo_title;
  const { html: body, toc } = decorateBody(d.body_html);
  const minutes = Math.max(3, Math.round((words(d.body_html) + words(d.faqs.map((f) => f.answer).join(" "))) / 230));

  const graph = [
    {
      "@type": ["Locksmith", "Organization"], "@id": `${SITE}/#person`, name: BRAND, url: `${SITE}/`,
      telephone: "+1-415-827-2539", email: "Charlottekeytechlocksmith@gmail.com",
      logo: { "@type": "ImageObject", url: `${UP}2023/12/logo-no-background.png` },
      address: { "@type": "PostalAddress", streetAddress: "4416 Providence Rd", addressLocality: "Charlotte", addressRegion: "NC", postalCode: "28226", addressCountry: "US" },
    },
    { "@type": "WebSite", "@id": `${SITE}/#website`, url: SITE, name: BRAND, publisher: { "@id": `${SITE}/#person` }, inLanguage: "en-US" },
    { "@type": "ImageObject", "@id": full, url: full, width: String(img.full[1]), height: String(img.full[2]), caption: d.image_alt, inLanguage: "en-US" },
    {
      "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, item: { "@id": `${SITE}/`, name: "Home" } },
        { "@type": "ListItem", position: 2, item: { "@id": `${SITE}/blog/`, name: "Blog" } },
        { "@type": "ListItem", position: 3, item: { "@id": url, name: d.h1 } },
      ],
    },
    {
      "@type": "WebPage", "@id": `${url}#webpage`, url, name: titleTag, datePublished: post.date, dateModified: post.modified,
      isPartOf: { "@id": `${SITE}/#website` }, primaryImageOfPage: { "@id": full }, breadcrumb: { "@id": `${url}#breadcrumb` }, inLanguage: "en-US",
    },
    {
      "@type": "BlogPosting", "@id": `${url}#richSnippet`, headline: d.h1, description: d.meta_description, keywords: d.primary_keyword,
      datePublished: post.date, dateModified: post.modified, wordCount: words(d.body_html),
      author: { "@id": `${SITE}/#person`, name: BRAND }, publisher: { "@id": `${SITE}/#person` },
      image: { "@id": full }, isPartOf: { "@id": `${url}#webpage` }, mainEntityOfPage: { "@id": `${url}#webpage` }, inLanguage: "en-US",
    },
    {
      "@type": "FAQPage", "@id": `${url}#faq`,
      mainEntity: d.faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
    },
  ];
  const ld = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");

  const head = `<!-- SEO (auto blog) -->
<title>${esc(titleTag)}</title>
<meta name="description" content="${esc(d.meta_description)}"/>
<meta name="robots" content="index, follow, max-snippet:-1, max-video-preview:-1, max-image-preview:large"/>
<link rel="canonical" href="${url}" />
<meta property="og:locale" content="en_US" />
<meta property="og:type" content="article" />
<meta property="og:title" content="${esc(titleTag)}" />
<meta property="og:description" content="${esc(d.meta_description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:site_name" content="${BRAND}" />
<meta property="og:updated_time" content="${post.modified}" />
<meta property="og:image" content="${full}" />
<meta property="og:image:width" content="${img.full[1]}" />
<meta property="og:image:height" content="${img.full[2]}" />
<meta property="og:image:alt" content="${esc(d.image_alt)}" />
<meta property="og:image:type" content="image/jpeg" />
<meta property="article:published_time" content="${post.date}" />
<meta property="article:modified_time" content="${post.modified}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(titleTag)}" />
<meta name="twitter:description" content="${esc(d.meta_description)}" />
<meta name="twitter:image" content="${full}" />
<meta name="twitter:label1" content="Written by" />
<meta name="twitter:data1" content="${BRAND}" />
<meta name="twitter:label2" content="Time to read" />
<meta name="twitter:data2" content="${minutes} minutes" />
<script type="application/ld+json" class="rank-math-schema">${ld}</script>
${POST_CSS}
<!-- /SEO -->`;

  // put the TOC after the opening (snippet) paragraph
  const tocHtml = toc.length >= 3
    ? `<nav class="kt-toc" aria-label="In this article"><strong>In this article</strong><ol>${toc
        .map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join("")}<li><a href="#faq">Frequently asked questions</a></li></ol></nav>`
    : "";
  const firstP = body.indexOf("</p>");
  const bodyWithToc = firstP > -1 ? body.slice(0, firstP + 4) + "\n" + tocHtml + "\n" + body.slice(firstP + 4) : tocHtml + body;

  const faqHtml = `<section class="kt-faq"><h2 class="wp-block-heading" id="faq">Frequently Asked Questions</h2>\n${d.faqs
    .map((f) => `<h3 class="wp-block-heading">${esc(f.question)}</h3>\n<p>${esc(f.answer)}</p>`).join("\n")}</section>`;

  const cta = `<div class="kt-cta"><h2>Need a Locksmith in the Charlotte Area?</h2><p>KeyTech Locksmith helps homes, drivers and businesses across Charlotte and nearby towns. Licensed, insured and ready to help.</p><a class="kt-btn" href="${TEL}">Call ${PHONE}</a><a class="kt-btn alt" href="${SITE}/contact-us/">Get a Free Quote</a></div>`;

  const rel = related.length
    ? `<section class="kt-related"><h2 class="wp-block-heading">Related Articles</h2><ul>${related
        .map((r) => `<li><a href="${SITE}${r.path}">${esc(r.title)}</a></li>`).join("")}</ul></section>`
    : "";

  const main = `<main id="content" class="site-main post type-post status-publish format-standard has-post-thumbnail hentry">

			<div class="page-header">
			<h1 class="entry-title">${esc(d.h1)}</h1>		</div>

	<div class="page-content kt-post">
<p class="kt-meta">Published <time datetime="${post.date}">${fmtDate(post.date)}</time> &middot; By ${BRAND} &middot; ${minutes} min read</p>
<figure class="wp-block-image aligncenter size-large"><img fetchpriority="high" decoding="async" width="${large[1]}" height="${large[2]}" src="${UP + large[0]}" alt="${esc(d.image_alt)}" /></figure>
${bodyWithToc}
${cta}
${faqHtml}
${rel}
	</div>

</main>`;

  let out = tpl;
  out = out.replace(/<!-- Search Engine Optimization by Rank Math[\s\S]*?<!-- \/Rank Math WordPress SEO plugin -->/, head);
  out = out.replace(/<main id="content"[\s\S]*?<\/main>/, main);
  out = out.replace(/postid-\d+/, "postid-auto");
  out = out.replace(/"post":\{"id":\d+,"title":"[^"]*","excerpt":"[^"]*","featuredImage":"[^"]*"\}/,
    `"post":{"id":0,"title":${JSON.stringify(encodeURIComponent(titleTag))},"excerpt":"","featuredImage":${JSON.stringify(UP + large[0]).replace(/\//g, "\\/")}}`);
  if (!out.includes(head) || !out.includes('class="page-content kt-post"')) throw new Error("Template markers not found; post page not rendered");
  return out;
}

const newestFirst = (posts) => [...posts].sort((a, b) => b.date.localeCompare(a.date));

// ---------------------------------------------------------------- listings, sitemap
function imgOf(post, pool) {
  return pool[post.image] || pool.emerg;
}

function blogIndexArticles(posts, pool) {
  return newestFirst(posts).map((p) => {
    const im = imgOf(p, pool);
    const l = im.large;
    const h = Math.round((800 * l[2]) / l[1]);
    return `			<article class="post">
				<h2 class="entry-title"><a href="${SITE}${p.path}">${esc(p.title)}</a></h2><a href="${SITE}${p.path}"><img width="800" height="${h}" src="${UP + l[0]}" class="attachment-large size-large wp-post-image" alt="${esc(p.alt)}" decoding="async" loading="lazy" /></a><p>${esc(p.excerpt)} <a href="${SITE}${p.path}">Read more &raquo;</a></p>
			</article>`;
  }).join("\n");
}

function cardArticle(p, pool) {
  const t = imgOf(p, pool).thumb;
  const h = Math.round((300 * t[2]) / t[1]);
  const ex = p.excerpt.length > 140 ? p.excerpt.slice(0, 137).replace(/\s+\S*$/, "") + "..." : p.excerpt;
  return `				<article class="elementor-post elementor-grid-item post type-post status-publish format-standard has-post-thumbnail hentry" role="listitem">
			<div class="elementor-post__card">
				<a class="elementor-post__thumbnail__link" href="${SITE}${p.path}" tabindex="-1"><div class="elementor-post__thumbnail"><img loading="lazy" decoding="async" width="300" height="${h}" src="${UP + t[0]}" class="attachment-medium size-medium" alt="${esc(p.alt)}" /></div></a>
				<div class="elementor-post__text">
				<h3 class="elementor-post__title">
			<a href="${SITE}${p.path}">
				${esc(p.title)}			</a>
		</h3>
				<div class="elementor-post__excerpt">
			<p>${esc(ex)}</p>
		</div>

		<a class="elementor-post__read-more" href="${SITE}${p.path}" aria-label="Read more about ${esc(p.title)}" tabindex="-1">
			Read More &raquo;		</a>

				</div>
					</div>
		</article>`;
}

function allHtmlFiles(dir = ROOT, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "wp-content" || e.name === "wp-includes" || e.name === "tools") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) allHtmlFiles(p, acc);
    else if (e.name === "index.html") acc.push(p);
  }
  return acc;
}

function rebuildListings(posts, pool) {
  // /blog/
  let blog = readSite("blog/index.html");
  blog = blog.replace(/(<main id="content" class="site-main">[\s\S]*?<div class="page-content">)[\s\S]*?(\s*<\/div>\s*<\/main>)/,
    (m, a, b) => `${a}\n${blogIndexArticles(posts, pool)}\n\t\t\t${b.trimStart()}`);
  blog = blog.replace(/<h1 class="entry-title">Archives<\/h1>/, '<h1 class="entry-title">Locksmith Tips &amp; Security Blog</h1>');
  writeSite("blog/index.html", blog);

  // "Latest Articles" card grids on home, service and area pages: newest 3
  const latest = newestFirst(posts).slice(0, 3).map((p) => cardArticle(p, pool)).join("\n");
  // pages marked kt-no-lockouts (towns over 20 miles from Charlotte) never show lockout articles
  const isLockout = (p) => /lock\s?-?out|locked out|keys locked|locked keys/i.test(p.title + " " + p.keyword);
  const latestNoLockout = newestFirst(posts).filter((p) => !isLockout(p)).slice(0, 3).map((p) => cardArticle(p, pool)).join("\n");
  let changed = 0;
  for (const f of allHtmlFiles()) {
    const h = fs.readFileSync(f, "utf8");
    if (!h.includes("elementor-posts-container")) continue;
    // the cards are consecutive <article> elements right after the container's opening tag
    const start = h.indexOf('<div class="elementor-posts-container');
    const openEnd = h.indexOf(">", start) + 1;
    const run = h.slice(openEnd).match(/^(?:\s*<article\b[\s\S]*?<\/article>)+/);
    if (!run) continue;
    const cards = h.includes("<!--kt-no-lockouts-->") ? latestNoLockout : latest;
    if (!cards) continue;
    const out = h.slice(0, openEnd) + "\n" + cards + h.slice(openEnd + run[0].length);
    if (out !== h) { fs.writeFileSync(f, out); changed++; }
  }

  // sitemaps
  const urls = newestFirst(posts).map((p) => `	<url>
		<loc>${SITE}${p.path}</loc>
		<lastmod>${p.modified}</lastmod>
		<image:image>
			<image:loc>${UP + imgOf(p, pool).full[0]}</image:loc>
		</image:image>
	</url>`).join("\n");
  const newest = posts.map((p) => p.modified).sort().pop();
  let sm = readSite("post-sitemap.xml");
  sm = sm.replace(/(<urlset[^>]*>)[\s\S]*(<\/urlset>)/, `$1\n	<url>\n		<loc>${SITE}/blog/</loc>\n		<lastmod>${newest}</lastmod>\n	</url>\n${urls}\n$2`);
  writeSite("post-sitemap.xml", sm);
  let si = readSite("sitemap_index.xml");
  si = si.replace(/(<loc>https:\/\/keytechlocksmithnc\.com\/post-sitemap\.xml<\/loc>\s*<lastmod>)[^<]*/, `$1${newest}`);
  writeSite("sitemap_index.xml", si);
  return changed;
}

// ---------------------------------------------------------------- main
async function main() {
  const topics = readJSON("topics.json");
  const posts = readJSON("posts.json");
  const pool = readJSON("images.json").pool;

  if (args.includes("--rebuild")) {
    console.log(`rebuilt listings on ${rebuildListings(posts, pool)} pages`);
    return;
  }
  if (args.includes("--rerender")) {
    // re-render every auto post from its saved draft (after a design change), keeping dates and URLs
    let n = 0;
    for (const p of posts) {
      const f = path.join(HERE, "drafts", p.path.split("/").filter(Boolean).pop() + ".json");
      if (p.legacy || !fs.existsSync(f)) continue;
      const d = JSON.parse(fs.readFileSync(f, "utf8"));
      const related = newestFirst(posts).filter((r) => r.path !== p.path && r.date < p.date).slice(0, 3);
      writeSite(p.path.slice(1) + "index.html", renderPost(p, d, pool[p.image], related));
      n++;
    }
    console.log(`re-rendered ${n} posts; rebuilt listings on ${rebuildListings(posts, pool)} pages`);
    return;
  }

  const usedKw = new Set(posts.map((p) => (p.keyword || "").toLowerCase()));
  const topic = topics.find((t) => !usedKw.has(t.keyword.toLowerCase())) || null;
  const targets = linkTargets();
  const allowed = new Set([...targets.map((t) => t.path), ...posts.map((p) => p.path)]);

  let draft;
  const fromIdx = args.indexOf("--from");
  if (fromIdx > -1) {
    draft = JSON.parse(fs.readFileSync(args[fromIdx + 1], "utf8"));
    const issues = review(draft, topic, allowed);
    if (issues.length) console.warn("draft issues:\n- " + issues.join("\n- "));
  } else {
    const examples = legacyExamples();
    let issues = [];
    for (let attempt = 1; attempt <= 3; attempt++) {
      console.log(`attempt ${attempt}: ${topic ? topic.keyword : "(model picks a new topic)"}`);
      draft = await askClaude(buildPrompt(topic, posts, targets, examples, issues));
      fs.writeFileSync(path.join(HERE, ".last-draft.json"), JSON.stringify(draft, null, 2));
      issues = review(draft, topic, allowed);
      if (!issues.length) break;
      console.warn("issues:\n- " + issues.join("\n- "));
    }
    // after 3 tries, publish with small flaws but never with invented facts or a thin post
    const hard = issues.filter((i) => /honesty|24\/7/.test(i));
    if (words(draft.body_html) < 1000) hard.push(`post is too short (${words(draft.body_html)} words)`);
    if (hard.length) throw new Error("Draft still breaks hard rules after 3 attempts:\n- " + hard.join("\n- "));
  }

  // trim soft length problems instead of failing
  if (draft.meta_description.length > 160) draft.meta_description = draft.meta_description.slice(0, 157).replace(/\s+\S*$/, "") + "...";

  const now = new Date();
  const iso = now.toISOString().replace(/\.\d+Z$/, "+00:00");
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  let slug = slugify(draft.slug || draft.primary_keyword || draft.h1);
  while (posts.some((p) => p.path.endsWith(`/${slug}/`)) || fs.existsSync(path.join(ROOT, String(yyyy), mm, slug))) slug += "-2";
  const post = {
    title: draft.h1,
    path: `/${yyyy}/${mm}/${slug}/`,
    date: iso,
    modified: iso,
    keyword: topic ? topic.keyword : draft.primary_keyword,
    excerpt: draft.excerpt,
    image: pickImage(topic ? topic.category : "general", posts, pool),
    alt: draft.image_alt,
  };
  const related = newestFirst(posts).slice(0, 3);
  writeSite(post.path.slice(1) + "index.html", renderPost(post, draft, pool[post.image], related));
  fs.mkdirSync(path.join(HERE, "drafts"), { recursive: true });
  fs.writeFileSync(path.join(HERE, "drafts", slug + ".json"), JSON.stringify(draft, null, 2) + "\n");
  posts.push(post);
  writeJSON("posts.json", posts);
  const pages = rebuildListings(posts, pool);

  console.log(`published ${SITE}${post.path}  (${words(draft.body_html)} words, image ${post.image}, ${pages} listing pages updated)`);
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `url=${SITE}${post.path}\ntitle=${post.title.replace(/\n/g, " ")}\n`);
  }
}

main().catch((e) => {
  console.error(e.stack || String(e));
  process.exit(1);
});
