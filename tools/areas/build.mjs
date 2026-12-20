// Location pages for keytechlocksmithnc.com: new towns, Charlotte neighborhoods, and city + service pages.
//
//   node tools/areas/build.mjs plan              list every page that will exist
//   node tools/areas/build.mjs gen [--only slug]  write missing page text with Claude (saved in content/)
//   node tools/areas/build.mjs render             build all pages from content/, add links, sitemap
//
// Each page is a clone of an existing page of the same kind, with its location-specific text rewritten.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { editableNodes, region } from "./extract.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const SITE = "https://keytechlocksmithnc.com";
const BRAND = "Key Tech Locksmith";
const MODEL = "claude-opus-5-5";
const P = JSON.parse(fs.readFileSync(path.join(HERE, "places.json"), "utf8"));
const CONTENT = path.join(HERE, "content");
fs.mkdirSync(CONTENT, { recursive: true });

const slug = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const site = (p) => path.join(ROOT, p);
const read = (p) => fs.readFileSync(site(p), "utf8");

const AREA_TEMPLATE = "service-areas/locksmith-concord-nc/index.html";
const AREA_SIBLINGS = ["locksmith-gastonia-nc", "locksmith-matthews", "locksmith-monroe", "locksmith-huntersville"].map((s) => `service-areas/${s}/index.html`);
const SERVICE_SIBLINGS = ["car-lockout-service-charlotte-nc", "house-lockout-charlotte-nc", "rekey-services-charlotte", "lock-change-charlotte-nc", "automotive-locksmith-charlotte-nc", "residential-locksmith-charlotte-nc"].map((s) => `services/${s}/index.html`);

// ---------------------------------------------------------------- the page plan
const townBySlug = new Map();
const townPath = (t) => t.existing || `/service-areas/locksmith-${slug(t.name)}-${t.st.toLowerCase()}/`;
for (const t of P.towns) townBySlug.set(slug(t.name), t);

function plan() {
  const pages = [];
  for (const t of P.towns.filter((t) => !t.existing)) {
    pages.push({ kind: "town", key: `town-${slug(t.name)}-${t.st.toLowerCase()}`, path: townPath(t), town: t, place: `${t.name}, ${t.st}`, template: AREA_TEMPLATE, siblings: AREA_SIBLINGS });
  }
  for (const n of P.neighborhoods) {
    pages.push({ kind: "hood", key: `hood-${slug(n)}`, path: `/service-areas/locksmith-charlotte/${slug(n)}/`, hood: n, town: townBySlug.get("charlotte"), place: `${n}, Charlotte, NC`, template: AREA_TEMPLATE, siblings: AREA_SIBLINGS });
  }
  for (const c of P.serviceCities) {
    const t = townBySlug.get(slug(c));
    for (const s of P.services) {
      if (P.existingServicePages[c]?.[s.key]) continue;
      if (isFar(t) && LOCKOUT_KEYS.includes(s.key)) continue;
      pages.push({
        kind: "service", key: `svc-${s.key}-${slug(c)}-${t.st.toLowerCase()}`, path: `/services/${s.key}-${slug(c)}-${t.st.toLowerCase()}/`,
        town: t, service: s, place: `${c}, ${t.st}`, template: s.template, siblings: SERVICE_SIBLINGS.filter((x) => x !== s.template),
      });
    }
  }
  return pages;
}

function servicePagePath(cityName, key) {
  const ex = P.existingServicePages[cityName]?.[key];
  if (ex) return ex;
  if (!P.serviceCities.includes(cityName)) return null;
  const t = townBySlug.get(slug(cityName));
  if (isFar(t) && LOCKOUT_KEYS.includes(key)) return null;
  return `/services/${key}-${slug(cityName)}-${t.st.toLowerCase()}/`;
}

const miles = (a, b) => {
  const dy = (a.lat - b.lat) * 69, dx = (a.lon - b.lon) * 69 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.sqrt(dx * dx + dy * dy);
};
const CLT = { lat: 35.23, lon: -80.84 };
const LOCKOUT_KEYS = ["car-lockout", "house-lockout"];
// owner's rule (new pages only): no lockout services more than 20 miles from Charlotte
const isFar = (t) => miles(t, CLT) > 20;
const nearestTowns = (t, n = 6) => P.towns.filter((x) => x !== t).sort((a, b) => miles(t, a) - miles(t, b)).slice(0, n);

// ---------------------------------------------------------------- writing with Claude
function prompt(pg, nodes) {
  const near = nearestTowns(pg.town, 6).map((t) => `${t.name}, ${t.st}`).join("; ");
  const who =
    pg.kind === "town" ? `the town of ${pg.place} (${pg.town.county} County)` :
    pg.kind === "hood" ? `the ${pg.hood} neighborhood of Charlotte, NC` :
    `${pg.service.label} service in ${pg.place} (${pg.town.county} County)`;
  const h1 =
    pg.kind === "town" ? `Locksmith ${pg.town.name} ${pg.town.st}` :
    pg.kind === "hood" ? `Locksmith ${pg.hood} Charlotte NC` :
    `${pg.service.h1} ${pg.town.name} ${pg.town.st}`;
  const keyword = h1;
  const far = pg.kind !== "hood" && isFar(pg.town);
  const farRule = far
    ? `
- LOCKOUTS ARE OFF LIMITS ON THIS PAGE: do not mention or offer lockout services of any kind (house, car, vehicle, business, commercial or safe lockouts, "locked out", "keys locked in", emergency entry). Rewrite any block about lockouts into a different topic: rekeying, lock changes and upgrades, lock repair, car key replacement, key fob and transponder programming, key duplication, commercial locks and master keys, smart and keypad locks, safes (combination changes, not lockouts).`
    : "";

  const system = `You write local landing pages for KeyTech Locksmith ("${BRAND}"), a mobile locksmith based at 4416 Providence Rd, Charlotte, NC that serves the region within about 50 miles of Charlotte.

You are rewriting an existing page so it targets a new location. You get the page's text blocks (numbered) and must return a replacement for EVERY block, same id, same role, similar length (paragraphs may be up to 30% longer), in plain text (no HTML, no markdown).

HARD RULES (a page that breaks any is rejected):
- Never mention drive time, travel time, arrival time, response time, ETAs, "minutes", "within the hour", distance in miles, or how far away we are.
- Never mention prices, costs, fees, quotes amounts, "cheap", "affordable", "inexpensive", "budget", "save money", or price comparisons. ("Free quote" is allowed only in the sense of asking for one.)
- Say that we serve this area and that we are always nearby / local to it. Phrase it naturally, at least twice on the page (for example "we're always nearby in ${pg.town.name}").
- No statistics, percentages, surveys, years in business, review quotes, customer names, or invented stories or past jobs. No "24/7", no guarantees.
- Local details must be real and well known (major roads, lakes, downtown, well-known districts, landmarks, common housing types). If you are not highly confident a place or fact is real, leave it out. Never invent neighborhood or business names.
- Do not give legal advice.${farRule} Never explain how to defeat a lock in a way that helps a burglar.
- Write fresh content: do not reuse sentences from the original; keep the same topic of each block so the page layout still makes sense. FAQ questions can be replaced with better local questions (but no questions about time or cost).
- American English, friendly and expert, second person where natural. Avoid filler ("in today's fast-paced world", "look no further", "delve").

SEO:
- Primary keyword: "${keyword}". Block with role h1 must be exactly: ${h1}
- Use the keyword naturally in the first paragraph and in one or two headings; use variations ("locksmith in ${pg.town.name}", "${pg.town.name} locksmith", "near ${pg.kind === "hood" ? pg.hood : pg.town.name}").
- Mention 2-4 nearby places we also serve, from: ${near}.
- seo_title: 45-60 characters, starts with the keyword. meta_description: 140-155 characters, includes the keyword and "always nearby" or "local", ends with a call to action. No times, no prices.`;

  const user = `Page to write: ${who}.
${pg.kind === "service" ? `Service: ${pg.service.label}. Keep the page focused on this one service.${far && pg.service.key === "automotive-locksmith" ? " Focus on car keys: replacement, duplication, key fobs, transponder and smart key programming, ignition and key problems. No lockouts." : ""}` : pg.kind === "hood" ? `This is a Charlotte neighborhood page: talk about the homes, apartments, condos and businesses typical of ${pg.hood}, but only real, well-known characteristics.` : far ? `This is a town page covering these services: rekeying, lock changes and upgrades, lock repair, car keys and key programming, key duplication, commercial locks and master keys, smart and keypad locks, safes. No lockout services.` : `This is a town page covering all our services: home, car and business lockouts, rekeying, lock changes, car keys and key programming, commercial locks, safes, smart locks.`}

Original blocks (these were written for a different location; rewrite each for the new one):
${nodes.map((n) => `#${n.id} [${n.role}] ${n.text}`).join("\n")}

Return JSON with seo_title, meta_description, and blocks: one {id, text} for each of ids ${nodes[0].id}-${nodes[nodes.length - 1].id}.`;
  return { system, user, h1 };
}

const SCHEMA = {
  type: "object", additionalProperties: false, required: ["seo_title", "meta_description", "blocks"],
  properties: {
    seo_title: { type: "string" }, meta_description: { type: "string" },
    blocks: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "text"], properties: { id: { type: "integer" }, text: { type: "string" } } } },
  },
};

const BANNED = [
  [/\b\d+\s*(?:-|to)?\s*\d*\s*(?:minutes?|mins?|hours?|hrs?)\b/i, "mentions a time"],
  [/\bminutes\b|\bwithin the hour\b|\beta\b|arrival time|response time|drive time|travel time|on the way in/i, "mentions arrival/drive time"],
  [/\bmiles?\b/i, "mentions distance in miles"],
  [/\$|\bprice|\bpricing|\bcost|\bfees?\b|\bcheap|\baffordab|\binexpensive|\bbudget|save money|\brates?\b/i, "mentions price/cost"],
  [/24\s*\/\s*7|24 hours|guarantee|\d+\s*%|percent|survey|statistic|years in business/i, "mentions 24/7, guarantees or statistics"],
];

function check(pg, nodes, d, h1) {
  const issues = [];
  const byId = new Map(d.blocks.map((b) => [b.id, b.text.trim()]));
  for (const n of nodes) {
    const t = byId.get(n.id);
    if (!t) { issues.push(`missing block #${n.id}`); continue; }
    if (n.role === "paragraph" || n.role === "faq-answer") {
      if (t.length < n.text.length * 0.55 && n.text.length > 80) issues.push(`block #${n.id} is much shorter than the original`);
    }
    if (n.role === "h1" && t !== h1) byId.set(n.id, h1);
  }
  const all = [d.seo_title, d.meta_description, ...byId.values()].join(" \n ");
  for (const [re, why] of BANNED) {
    const m = all.match(re);
    if (m) issues.push(`${why}: "${m[0]}"`);
  }
  if (pg.kind !== "hood" && isFar(pg.town)) {
    const m = all.match(/lock\s?-?outs?|locked out|locked (?:my |your |the |their )?keys|keys locked/i);
    if (m) issues.push(`this page must not mention lockouts: "${m[0]}"`);
  }
  if (!/always nearby|always close|always local|nearby/i.test(all)) issues.push('say that we are always nearby');
  if (d.meta_description.length > 165) issues.push("meta_description is too long (max 155)");
  return { issues, blocks: [...byId.entries()].map(([id, text]) => ({ id, text })) };
}

async function generate(pg) {
  const { default: Anthropic } = await import("../blog/node_modules/@anthropic-ai/sdk/index.mjs");
  const client = new Anthropic();
  const { nodes } = editableNodes(site(pg.template), pg.siblings.map(site));
  const pr = prompt(pg, nodes);
  let issues = [];
  for (let attempt = 1; attempt <= 3; attempt++) {
    const msg = await client.beta.messages.stream({
      model: MODEL, max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: pr.system,
      messages: [{ role: "user", content: pr.user + (issues.length ? `\n\nYOUR LAST VERSION WAS REJECTED. Fix:\n- ${issues.join("\n- ")}` : "") }],
    }).finalMessage();
    if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") { issues = [`stopped: ${msg.stop_reason}`]; continue; }
    const d = JSON.parse(msg.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
    const r = check(pg, nodes, d, pr.h1);
    issues = r.issues;
    usage.in += msg.usage.input_tokens; usage.out += msg.usage.output_tokens;
    if (!issues.length) {
      const out = { path: pg.path, kind: pg.kind, template: pg.template, h1: pr.h1, seo_title: d.seo_title, meta_description: d.meta_description, blocks: r.blocks, generated: new Date().toISOString() };
      fs.writeFileSync(path.join(CONTENT, pg.key + ".json"), JSON.stringify(out, null, 2) + "\n");
      return true;
    }
    console.warn(`  ${pg.key} attempt ${attempt}: ${issues.join("; ")}`);
  }
  console.error(`FAILED ${pg.key}: ${issues.join("; ")}`);
  return false;
}
const usage = { in: 0, out: 0 };

// ---------------------------------------------------------------- rendering
const LINKS_CSS = `<style id="kt-areas-css">
.kt-areas{max-width:1140px;margin:40px auto;padding:0 20px;font-family:inherit}
.kt-areas h2{color:#002F84!important;font-size:28px!important;margin:0 0 14px!important;line-height:1.3}
.kt-areas h3{color:#1148AD!important;font-size:20px!important;margin:22px 0 10px!important}
.kt-areas ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:10px}
.kt-areas li a{display:inline-block;padding:9px 16px;border:1px solid #1148AD;border-radius:30px;color:#1148AD!important;text-decoration:none!important;font-size:15px;background:#fff}
.kt-areas li a:hover{background:#1148AD;color:#fff!important}
.kt-areas p{color:#555;margin:0 0 6px}
</style>`;

function linksBlock(title, groups) {
  const body = groups.filter((g) => g.links.length).map((g) =>
    `<h3>${esc(g.title)}</h3><ul>${g.links.map((l) => `<li><a href="${SITE}${l.href}">${esc(l.text)}</a></li>`).join("")}</ul>`).join("\n");
  return `<!--kt-areas--><section class="kt-areas" aria-label="${esc(title)}">${LINKS_CSS}<h2>${esc(title)}</h2>\n${body}</section><!--/kt-areas-->`;
}

const allServicesFor = (cityName) =>
  P.services.map((s) => ({ s, href: servicePagePath(cityName, s.key) })).filter((x) => x.href)
    .map((x) => ({ href: x.href, text: `${x.s.label} in ${cityName}` }));

function linksFor(pg) {
  const t = pg.town;
  const near = nearestTowns(t, 8).map((x) => ({ href: townPath(x), text: `Locksmith ${x.name}, ${x.st}` }));
  const hoods = P.neighborhoods.map((n) => ({ href: `/service-areas/locksmith-charlotte/${slug(n)}/`, text: `${n}` }));
  if (pg.kind === "hood") {
    return linksBlock(`Locksmith Service Across Charlotte`, [
      { title: `Locksmith services near ${pg.hood}`, links: allServicesFor("Charlotte") },
      { title: "Other Charlotte neighborhoods we serve", links: [{ href: "/service-areas/locksmith-charlotte/", text: "All of Charlotte" }, ...hoods.filter((h) => h.text !== pg.hood)] },
      { title: "Nearby towns", links: near.slice(0, 6) },
    ]);
  }
  if (pg.kind === "service") {
    return linksBlock(`More Locksmith Help in ${t.name}`, [
      { title: `Other services in ${t.name}`, links: [{ href: townPath(t), text: `Locksmith ${t.name}, ${t.st}` }, ...allServicesFor(t.name).filter((l) => l.href !== pg.path)] },
      { title: `${pg.service.label} nearby`, links: P.serviceCities.filter((c) => c !== t.name).map((c) => ({ href: servicePagePath(c, pg.service.key), text: `${pg.service.label} ${c}` })).filter((l) => l.href) },
    ]);
  }
  // town page (new or existing)
  return linksBlock(`Areas We Serve Near ${t.name}`, [
    { title: `Locksmith services in ${t.name}`, links: allServicesFor(t.name) },
    { title: "Nearby towns we serve", links: near },
    ...(t.name === "Charlotte" ? [{ title: "Charlotte neighborhoods", links: hoods }] : []),
  ]);
}

function headBlock(c, url) {
  const title = (c.seo_title + " - " + BRAND).length <= 65 ? `${c.seo_title} - ${BRAND}` : c.seo_title;
  const faq = [];
  for (let i = 0; i < c.blocks.length; i++) {
    const n = c._nodes[i];
    if (n?.role === "faq-question" && c._nodes[i + 1]?.role === "faq-answer") faq.push({ q: c.blocks[i].text, a: c.blocks[i + 1].text });
  }
  const crumbs = [{ name: "Home", url: `${SITE}/` }, { name: "Service Areas", url: `${SITE}/service-areas/` }];
  if (c.kind === "hood") crumbs.push({ name: "Charlotte", url: `${SITE}/service-areas/locksmith-charlotte/` });
  if (c.kind === "service") crumbs.splice(1, 1, { name: "Services", url: `${SITE}/services/` });
  crumbs.push({ name: c.h1, url });
  const graph = [
    {
      "@type": ["Locksmith", "Organization"], "@id": `${SITE}/#person`, name: BRAND, url: `${SITE}/`, telephone: "+1-704-316-9080",
      address: { "@type": "PostalAddress", streetAddress: "4416 Providence Rd", addressLocality: "Charlotte", addressRegion: "NC", postalCode: "28226", addressCountry: "US" },
    },
    { "@type": "WebSite", "@id": `${SITE}/#website`, url: SITE, name: BRAND, publisher: { "@id": `${SITE}/#person` }, inLanguage: "en-US" },
    { "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: crumbs.map((b, i) => ({ "@type": "ListItem", position: i + 1, item: { "@id": b.url, name: b.name } })) },
    { "@type": "WebPage", "@id": `${url}#webpage`, url, name: title, description: c.meta_description, isPartOf: { "@id": `${SITE}/#website` }, breadcrumb: { "@id": `${url}#breadcrumb` }, inLanguage: "en-US" },
    {
      "@type": "Service", "@id": `${url}#service`, name: c.h1, serviceType: c._serviceType, provider: { "@id": `${SITE}/#person` },
      areaServed: { "@type": c.kind === "hood" ? "Place" : "City", name: c._areaName },
    },
    ...(faq.length ? [{ "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }] : []),
  ];
  const ld = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
  const img = `${SITE}/wp-content/uploads/2026/05/site-logo-transparent-e1778791946543.png`;
  return `<!-- SEO (area pages) -->
<title>${esc(title)}</title>
<meta name="description" content="${esc(c.meta_description)}"/>
<meta name="robots" content="index, follow, max-snippet:-1, max-video-preview:-1, max-image-preview:large"/>
<link rel="canonical" href="${url}" />
<meta property="og:locale" content="en_US" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(c.meta_description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:site_name" content="${BRAND}" />
<meta property="og:image" content="${img}" />
<meta property="og:image:width" content="511" />
<meta property="og:image:height" content="268" />
<meta property="og:image:alt" content="${esc(c.h1)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(c.meta_description)}" />
<meta name="twitter:image" content="${img}" />
<script type="application/ld+json" class="rank-math-schema">${ld}</script>
<!-- /SEO -->`;
}


// remove a whole Elementor container (div with balanced nesting) that starts at `at`
function removeDivAt(html, at) {
  const re = /<div\b|<\/div>/g;
  re.lastIndex = at;
  let depth = 0, m;
  while ((m = re.exec(html))) {
    depth += m[0] === "</div>" ? -1 : 1;
    if (depth === 0) return html.slice(0, at) + html.slice(re.lastIndex);
  }
  return html;
}

// far towns (new pages only): drop lockout service cards and lockout wording from shared sections
function stripLockouts(html) {
  for (const title of ["House Lockout", "Car Lockouts", "Car Lockout", "Commercial Lockout", "Safe Lockout"]) {
    let i;
    while ((i = html.indexOf(`>${title}</h4>`)) > -1) {
      const box = html.lastIndexOf('id="services-box"', i);
      const start = html.lastIndexOf("<div", box);
      if (box < 0 || i - start > 6000) break;
      html = removeDivAt(html, start);
    }
  }
  // quote form: drop lockout choices from the service dropdown data (plain and HTML-escaped JSON)
  html = html.replace(/\{[^{}]*"label":"[^"]*Lockouts?"[^{}]*\},?/g, "")
    .replace(/\{(?:(?!\}).)*?&quot;label&quot;:&quot;[^&]*Lockouts?&quot;(?:(?!\}).)*?\},?/g, "")
    .replace(/,(\s*\])/g, "$1");
  html = html.replace(/Need Emergency Locksmith Help\?/g, "Need Locksmith Help?")
    .replace(/We handle urgent lockouts, lost keys, broken keys, stuck locks,/g, "We handle lost keys, broken keys, stuck locks,")
    .replace(/From lockouts and rekeying to car keys/g, "From rekeying to car keys")
    .replace(/Locked out of your car\? Our mobile and expert automotive locksmith services get you back on the road swiftly\./g,
      "Lost or broken car key? Our mobile automotive locksmith service handles key replacement and programming.")
    .replace(/from lock repair to emergency entries/g, "from lock repair to lock upgrades")
    .replace(/Locked out of your office\? Our commercial lockout response is swift and secure\./g, "Keep your business secure with rekeying, master keys and lock upgrades.");
  return html;
}

// the Concord template's cards link to Concord pages; send them to this town's page or the main service page
function fixCardLinks(html, pg) {
  const auto = servicePagePath(pg.town.name, "automotive-locksmith") || "/services/automotive-locksmith-charlotte-nc/";
  return html.replace(/https:\/\/keytechlocksmithnc\.com\/services\/automotive-locksmith-concord\//g, SITE + auto)
    .replace(/https:\/\/keytechlocksmithnc\.com\/services\/commercial-locksmith-concord\//g, SITE + "/services/commercial-locksmith-charlotte-nc/");
}

const htmlText = (s) => esc(s).replace(/&quot;/g, '"').replace(/'/g, "&#8217;");

function renderPage(pg, c) {
  const { html, nodes } = editableNodes(site(c.template), pg.siblings.map(site));
  if (nodes.length !== c.blocks.length) throw new Error(`${pg.key}: template has ${nodes.length} blocks, content has ${c.blocks.length}`);
  const byId = new Map(c.blocks.map((b) => [b.id, b.text]));
  let out = html;
  for (const n of [...nodes].sort((a, b) => b.start - a.start)) {
    const t = byId.get(n.id);
    const pad = n.role === "faq-question" ? ` ${htmlText(t)} ` : htmlText(t);
    out = out.slice(0, n.start) + pad + out.slice(n.end);
  }
  if (pg.kind !== "hood" && isFar(pg.town)) out = stripLockouts(out).replace("</head>", "<!--kt-no-lockouts-->\n</head>");
  if (c.template === AREA_TEMPLATE) out = fixCardLinks(out, pg);
  // owner's rule for new pages: no prices and no arrival times, even in the shared design text
  out = out.replace(/>Affordable\s*</g, ">Local Team<").replace(/>Fast Arrival</g, ">Always Nearby<")
    .replace(/Enhance security affordably with our lock rekey service/g, "Enhance security with our lock rekey service");
  const url = SITE + pg.path;
  const meta = {
    ...c, _nodes: nodes,
    _areaName: pg.kind === "hood" ? `${pg.hood}, Charlotte, NC` : `${pg.town.name}, ${pg.town.st}`,
    _serviceType: pg.kind === "service" ? pg.service.label : "Locksmith",
  };
  out = out.replace(/<!-- Search Engine Optimization by Rank Math[\s\S]*?<!-- \/Rank Math WordPress SEO plugin -->/, headBlock(meta, url));
  out = out.replace(/"post":\{"id":(\d+),"title":"[^"]*"/, (m, id) => `"post":{"id":${id},"title":${JSON.stringify(encodeURIComponent(c.seo_title))}`);
  // links section right before the site footer
  const [, footerAt] = region(out);
  const footerDiv = out.lastIndexOf("<div", footerAt);
  out = out.slice(0, footerDiv) + linksFor(pg) + "\n" + out.slice(footerDiv);
  // leftover mentions of the template's own location are a bug
  const tplPlace = c.template.includes("concord") ? "Concord" : "Charlotte";
  const [a, b] = region(out);
  const leftovers = (out.slice(a, b).replace(/<!--kt-areas-->[\s\S]*?<!--\/kt-areas-->/, "").replace(/<[^>]+>/g, " ").match(new RegExp(`\\b${tplPlace}\\b`, "g")) || []).length;
  return { out, leftovers };
}

function injectLinks(file, block) {
  let h = fs.readFileSync(file, "utf8");
  h = h.replace(/<!--kt-areas-->[\s\S]*?<!--\/kt-areas-->\n?/, "");
  const [, footerAt] = region(h);
  const footerDiv = h.lastIndexOf("<div", footerAt);
  h = h.slice(0, footerDiv) + block + "\n" + h.slice(footerDiv);
  fs.writeFileSync(file, h);
}

function render() {
  const pages = plan();
  const done = [];
  for (const pg of pages) {
    const f = path.join(CONTENT, pg.key + ".json");
    if (!fs.existsSync(f)) continue;
    const c = JSON.parse(fs.readFileSync(f, "utf8"));
    const { out, leftovers } = renderPage(pg, c);
    if (leftovers && !(pg.kind === "hood" || pg.kind === "town")) console.warn(`  note: ${pg.key} still mentions the template city ${leftovers}x`);
    const dest = site(pg.path.slice(1) + "index.html");
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, out);
    done.push(pg);
  }
  // existing town pages get the same "areas near you" links
  for (const t of P.towns.filter((t) => t.existing)) injectLinks(site(t.existing.slice(1) + "index.html"), linksFor({ kind: "town", town: t }));
  // existing city+service pages link to their siblings
  for (const [city, svcs] of Object.entries(P.existingServicePages)) {
    for (const [key, p] of Object.entries(svcs)) {
      const s = P.services.find((x) => x.key === key);
      injectLinks(site(p.slice(1) + "index.html"), linksFor({ kind: "service", town: townBySlug.get(slug(city)), service: s, path: p }));
    }
  }
  // hub page: full directory
  const live = new Set(done.map((d) => d.path));
  const towns = P.towns.filter((t) => t.existing || live.has(townPath(t))).sort((a, b) => a.name.localeCompare(b.name));
  injectLinks(site("service-areas/index.html"), linksBlock("Every Area We Serve", [
    { title: "North Carolina", links: towns.filter((t) => t.st === "NC").map((t) => ({ href: townPath(t), text: t.name })) },
    { title: "South Carolina", links: towns.filter((t) => t.st === "SC").map((t) => ({ href: townPath(t), text: t.name })) },
    { title: "Charlotte neighborhoods", links: P.neighborhoods.filter((n) => live.has(`/service-areas/locksmith-charlotte/${slug(n)}/`)).map((n) => ({ href: `/service-areas/locksmith-charlotte/${slug(n)}/`, text: n })) },
    { title: "Services by city", links: P.serviceCities.flatMap((c) => P.services.map((s) => ({ href: servicePagePath(c, s.key), text: `${s.label} ${c}` }))).filter((l) => l.href && (live.has(l.href) || Object.values(P.existingServicePages).some((v) => Object.values(v).includes(l.href)))) },
  ]));
  // sitemap
  let sm = read("page-sitemap.xml").replace(/\s*<!--kt-areas-->[\s\S]*?<!--\/kt-areas-->/, "");
  const now = new Date().toISOString().replace(/\.\d+Z$/, "+00:00");
  const urls = done.map((d) => `\t<url>\n\t\t<loc>${SITE}${d.path}</loc>\n\t\t<lastmod>${now}</lastmod>\n\t</url>`).join("\n");
  sm = sm.replace("</urlset>", `<!--kt-areas-->\n${urls}\n<!--/kt-areas-->\n</urlset>`);
  fs.writeFileSync(site("page-sitemap.xml"), sm);
  let si = read("sitemap_index.xml").replace(/(<loc>https:\/\/keytechlocksmithnc\.com\/page-sitemap\.xml<\/loc>\s*<lastmod>)[^<]*/, `$1${now}`);
  fs.writeFileSync(site("sitemap_index.xml"), si);
  console.log(`rendered ${done.length} of ${pages.length} planned pages; links added to existing pages, hub and sitemap`);
}

// ---------------------------------------------------------------- main
const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "plan") {
  const pages = plan();
  for (const p of pages) console.log(`${p.kind.padEnd(7)} ${p.path}${fs.existsSync(path.join(CONTENT, p.key + ".json")) ? "  (written)" : ""}`);
  console.log(`${pages.length} pages`);
} else if (cmd === "gen") {
  const only = rest.includes("--only") ? rest[rest.indexOf("--only") + 1] : null;
  const limit = rest.includes("--limit") ? Number(rest[rest.indexOf("--limit") + 1]) : Infinity;
  const todo = plan().filter((p) => (only ? only.split(",").includes(p.key) : !fs.existsSync(path.join(CONTENT, p.key + ".json")))).slice(0, limit);
  console.log(`writing ${todo.length} pages`);
  let i = 0, ok = 0;
  const worker = async () => {
    while (i < todo.length) {
      const pg = todo[i++];
      try { if (await generate(pg)) { ok++; console.log(`  ok ${pg.key}`); } }
      catch (e) { console.error(`  error ${pg.key}: ${e.message}`); }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const cost = (usage.in * 4 + usage.out * 20) / 1e6;
  console.log(`done: ${ok}/${todo.length}; tokens in ${usage.in} out ${usage.out}; about $${cost.toFixed(2)}`);
} else if (cmd === "render") {
  render();
} else {
  console.log("usage: build.mjs plan | gen [--only key] [--limit n] | render");
}
