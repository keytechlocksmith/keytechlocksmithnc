// Audit generated area pages: banned wording, lockouts on far pages, and copied text between pages.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const files = fs.readdirSync(path.join(HERE, "content")).filter((f) => f.endsWith(".json"));
const docs = files.map((f) => JSON.parse(fs.readFileSync(path.join(HERE, "content", f), "utf8")));

const shingles = (t) => {
  const w = t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const s = new Set();
  for (let i = 0; i + 6 <= w.length; i++) s.add(w.slice(i, i + 6).join(" "));
  return s;
};
const body = (d) => d.blocks.map((b) => b.text).join(" ");
const sh = docs.map((d) => shingles(body(d)));
let worst = [];
for (let i = 0; i < docs.length; i++)
  for (let j = i + 1; j < docs.length; j++) {
    const a = sh[i], b = sh[j];
    let n = 0; for (const x of a) if (b.has(x)) n++;
    worst.push([n / Math.min(a.size, b.size), docs[i].path, docs[j].path]);
  }
worst.sort((a, b) => b[0] - a[0]);
console.log("most similar pairs (share of 6-word phrases in common):");
for (const [r, a, b] of worst.slice(0, 6)) console.log(`  ${(r * 100).toFixed(1)}%  ${a}  ~  ${b}`);

let problems = 0;
for (const d of docs) {
  const f = path.join(ROOT, d.path.slice(1), "index.html");
  if (!fs.existsSync(f)) { console.log(`not rendered: ${d.path}`); problems++; continue; }
  const h = fs.readFileSync(f, "utf8");
  const a = h.indexOf('data-elementor-type="wp-page"'), z = h.indexOf('data-elementor-id="60"');
  const text = h.slice(a, z).replace(/<!--kt-areas-->[\s\S]*?<!--\/kt-areas-->/, "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")
    .replace(/<div class="elementor-posts-container[\s\S]*?<\/article>\s*<\/div>/, "").replace(/<[^>]+>/g, " ");
  const all = body(d) + " " + d.seo_title + " " + d.meta_description;
  const bad = all.match(/\$|\bprice|\bcost|cheap|afford|\bminutes?\b|\bhours?\b|\bmiles?\b|24\/7|guarantee/i);
  if (bad) { console.log(`wording "${bad[0]}" in ${d.path}`); problems++; }
  if (h.includes("<!--kt-no-lockouts-->") && /lock\s?-?outs?\b|locked out/i.test(text.replace(/Reasonable price[^.]*|lock outs\./g, ""))) {
    const m = text.match(/.{40}(lock\s?-?outs?\b|locked out).{20}/i);
    console.log(`lockout text on far page ${d.path}: ${m && m[0].replace(/\s+/g, " ")}`); problems++;
  }
  if (!/always nearby|nearby/i.test(all)) { console.log(`no "nearby" in ${d.path}`); problems++; }
}
console.log(`${docs.length} pages checked, ${problems} problems`);
