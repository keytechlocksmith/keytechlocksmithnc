// Finds the location-specific text nodes in an Elementor template page.
// A node is "editable" when its text is not shared word-for-word with the sibling pages
// (testimonials, service cards, form copy and footer are identical everywhere, so they are skipped).
import fs from "node:fs";

const NODE_RE =
  /(<h[1-3] class="elementor-heading-title[^"]*">)([\s\S]*?)(<\/h[1-3]>)|(<div class="e-n-accordion-item-title-text">)([\s\S]*?)(<\/div>)|(<p(?: class="[^"]*")?>)([\s\S]*?)(<\/p>)/g;

export const plain = (s) =>
  s.replace(/<[^>]+>/g, "").replace(/&#8217;|&rsquo;/g, "’").replace(/&amp;/g, "&").replace(/&#8211;/g, "–")
    .replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export function region(html) {
  const a = html.indexOf('data-elementor-type="wp-page"');
  const b = html.indexOf('data-elementor-type="wp-post" data-elementor-id="60"', a);
  if (a < 0 || b < 0) throw new Error("template markers not found");
  return [a, b];
}

function nodes(html) {
  const [a, b] = region(html);
  const out = [];
  for (const m of html.slice(a, b).matchAll(NODE_RE)) {
    const open = m[1] || m[4] || m[7];
    const inner = m[2] ?? m[5] ?? m[8];
    const start = a + m.index + open.length;
    // skip text inside the testimonials widget, post cards and forms
    const before = html.slice(Math.max(0, start - 4000), start);
    if (/trustindex|ti-review|elementor-post__|mf-input|elementor-icon-box-title/.test(before.slice(-600))) continue;
    out.push({ start, end: start + inner.length, inner, text: plain(inner), tag: open.startsWith("<h") ? open.slice(1, 3) : open.includes("accordion") ? "faq-q" : "p" });
  }
  return out;
}

// templatePath: the page to clone; siblingPaths: pages of the same kind used to detect boilerplate
export function editableNodes(templatePath, siblingPaths) {
  // ignore link blocks this tool added earlier (they would otherwise be cloned onto the new page)
  const clean = (h) => h.replace(/<!--kt-areas-->[\s\S]*?<!--\/kt-areas-->\n?/g, "");
  const html = clean(fs.readFileSync(templatePath, "utf8"));
  const sib = siblingPaths.map((p) => new Set(nodes(clean(fs.readFileSync(p, "utf8"))).map((n) => n.text)));
  const list = nodes(html).filter((n) => n.text.length >= 12 && sib.filter((s) => s.has(n.text)).length < Math.max(1, Math.ceil(sib.length / 2)));
  // number them and tag FAQ answers (the <p> right after an accordion question)
  let lastQ = false;
  return {
    html,
    nodes: list.map((n, i) => {
      const role = n.tag === "faq-q" ? "faq-question" : lastQ && n.tag === "p" ? "faq-answer" : n.tag === "h1" ? "h1" : n.tag === "p" ? "paragraph" : "heading";
      lastQ = n.tag === "faq-q";
      return { ...n, id: i + 1, role };
    }),
  };
}

if (process.argv[1].endsWith("extract.mjs")) {
  const [, , tpl, ...sibs] = process.argv;
  const { nodes: ns } = editableNodes(tpl, sibs);
  for (const n of ns) console.log(`${n.id} [${n.role}] ${n.text.slice(0, 110)}${/<a |<strong/.test(n.inner) ? "  <<HAS TAGS>>" : ""}`);
}
