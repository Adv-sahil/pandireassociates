#!/usr/bin/env node
// Static-site checks for pandireassociates.in — no dependencies.
// Usage: node scripts/validate-site.mjs [siteDir]
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname, normalize } from "node:path";
import vm from "node:vm";

const ROOT = resolve(process.argv[2] || ".");
const errors = [];
const warnings = [];
const err = (f, m) => errors.push(`${f}: ${m}`);
const warn = (f, m) => warnings.push(`${f}: ${m}`);

const pages = readdirSync(ROOT).filter((f) => f.endsWith(".html"));
if (!pages.length) err(ROOT, "no HTML pages found");

/* ---------- translations ---------- */
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(ROOT, "js/translations.js"), "utf8"), sandbox);
const I18N = sandbox.window.I18N || {};
const LANGS = ["en", "hi", "mr"];
for (const l of LANGS) if (!I18N[l]) err("translations.js", `missing language "${l}"`);
const enKeys = Object.keys(I18N.en || {});
for (const l of LANGS) {
  const d = I18N[l] || {};
  for (const k of enKeys) if (!(k in d)) err("translations.js", `[${l}] missing key "${k}"`);
  for (const k of Object.keys(d)) {
    if (!(k in I18N.en)) err("translations.js", `[${l}] key "${k}" not in English dictionary`);
    if (typeof d[k] !== "string" || !d[k].trim()) err("translations.js", `[${l}] empty value for "${k}"`);
  }
}

/* ---------- helpers ---------- */
const attrRe = (name) => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, "gi");
const all = (re, s) => [...s.matchAll(re)].map((m) => m[1]);
const isExternal = (u) => /^(https?:|mailto:|tel:|data:|\/\/)/i.test(u);
const idsByPage = {};

function localTarget(page, url) {
  const clean = url.split("#")[0].split("?")[0];
  if (!clean) return null;
  const p = clean.startsWith("/") ? join(ROOT, clean) : join(dirname(join(ROOT, page)), clean);
  return normalize(decodeURI(p));
}

for (const page of pages) {
  const html = readFileSync(join(ROOT, page), "utf8");
  idsByPage[page] = new Set(all(/\sid="([^"]+)"/g, html));
}

/* ---------- per-page checks ---------- */
for (const page of pages) {
  const html = readFileSync(join(ROOT, page), "utf8");

  if (!/^<!DOCTYPE html>/i.test(html)) err(page, "missing <!DOCTYPE html>");
  if (!/<html[^>]*\slang="[a-z]{2}"/.test(html)) err(page, "missing <html lang>");
  if (!/<title>[^<]{10,}<\/title>/.test(html)) err(page, "missing or short <title>");
  const desc = html.match(/<meta name="description" content="([^"]*)"/);
  if (!desc) err(page, "missing meta description");
  else if (desc[1].length > 300) warn(page, `meta description is ${desc[1].length} chars`);
  if (page !== "404.html" && !/<link rel="canonical" href="https:\/\/pandireassociates\.in\//.test(html)) err(page, "missing canonical URL");
  if (page !== "404.html" && !/property="og:image"/.test(html)) err(page, "missing og:image");
  const h1s = (html.match(/<h1[\s>]/g) || []).length;
  if (h1s !== 1) err(page, `expected exactly one <h1>, found ${h1s}`);
  if (!/<main id="main"/.test(html)) err(page, "missing <main id=\"main\">");

  // duplicate ids
  const ids = all(/\sid="([^"]+)"/g, html);
  const seen = new Set();
  for (const id of ids) { if (seen.has(id)) err(page, `duplicate id "${id}"`); seen.add(id); }

  // images
  for (const tag of html.match(/<img\b[^>]*>/g) || []) {
    if (!/\salt="/.test(tag)) err(page, `<img> without alt: ${tag.slice(0, 90)}`);
    if (!/\swidth="\d+"/.test(tag) || !/\sheight="\d+"/.test(tag)) err(page, `<img> without width/height: ${tag.slice(0, 90)}`);
  }
  for (const tag of html.match(/<iframe\b[^>]*>/g) || []) {
    if (!/\stitle="[^"]+"/.test(tag)) err(page, "<iframe> without title");
  }

  // local references
  const refs = [...all(attrRe("href"), html), ...all(attrRe("src"), html)];
  for (const s of [...all(attrRe("srcset"), html), ...all(attrRe("imagesrcset"), html)]) {
    for (const part of s.split(",")) refs.push(part.trim().split(/\s+/)[0]);
  }
  for (const u of refs) {
    if (!u || isExternal(u)) continue;
    if (u.startsWith("#")) {
      if (u.length > 1 && !idsByPage[page].has(u.slice(1))) err(page, `broken in-page anchor ${u}`);
      continue;
    }
    const target = localTarget(page, u);
    if (!target || !existsSync(target) || !statSync(target).isFile()) { err(page, `missing local file: ${u}`); continue; }
    const hash = u.split("#")[1];
    if (hash && target.endsWith(".html")) {
      const tp = target.slice(ROOT.length + 1).replace(/\\/g, "/");
      if (idsByPage[tp] && !idsByPage[tp].has(hash)) err(page, `broken anchor ${u}`);
    }
  }

  // tel/mailto sanity
  for (const u of all(attrRe("href"), html)) {
    if (u.startsWith("tel:") && !/^tel:\+91\d{10}$/.test(u)) err(page, `unexpected tel link ${u}`);
    if (u.startsWith("mailto:") && !/^mailto:[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(u)) err(page, `bad mailto ${u}`);
  }

  // i18n keys used by the page
  for (const k of all(/\sdata-i18n="([^"]+)"/g, html)) if (!(k in (I18N.en || {}))) err(page, `data-i18n key "${k}" not in translations`);
  for (const spec of all(/\sdata-i18n-attr="([^"]+)"/g, html)) {
    for (const pair of spec.split(";")) {
      const k = (pair.split(":")[1] || "").trim();
      if (!(k in (I18N.en || {}))) err(page, `data-i18n-attr key "${k}" not in translations`);
    }
  }
  const tk = html.match(/data-title-key="([^"]+)"/);
  if (tk && !(tk[1] in (I18N.en || {}))) err(page, `title key "${tk[1]}" missing`);

  // A bare "MOU" must always be written out in full.
  const text = html.replace(/<script[\s\S]*?<\/script>/g, "");
  for (const m of text.matchAll(/MOU/g)) {
    const ctx = text.slice(Math.max(0, m.index - 40), m.index + 3);
    if (!/Memorandum of Understanding \(MOU$/.test(ctx)) err(page, `bare "MOU" found: …${ctx}`);
  }
}

/* ---------- mandated content ---------- */
const REQUIRED_EN = {
  court_hc_bombay: "High Court at Bombay — Appellate & Original Side",
  court_hc_kolhapur: "Bombay High Court Bench at Kolhapur",
  court_mat: "Maharashtra Administrative Tribunal, Mumbai",
  court_cat: "Central Administrative Tribunal, Mumbai",
  court_mahareat: "MahaRERA Appellate Tribunal, Mumbai",
  court_college: "College Tribunal, Mumbai",
  court_school: "School Tribunal, Mumbai",
  work7_sub8: "Memorandum of Understanding (MOU)",
};
for (const [k, v] of Object.entries(REQUIRED_EN)) {
  if ((I18N.en || {})[k] !== v) err("translations.js", `en.${k} must be exactly "${v}"`);
}
for (const l of ["hi", "mr"]) {
  const v = (I18N[l] || {}).work7_sub8 || "";
  if (!/MOU/.test(v) || !/मेमोर/.test(v)) err("translations.js", `${l}.work7_sub8 must spell out Memorandum of Understanding (MOU)`);
}
const practice = existsSync(join(ROOT, "practice-areas.html")) ? readFileSync(join(ROOT, "practice-areas.html"), "utf8") : "";
for (const k of Object.keys(REQUIRED_EN)) {
  if (!practice.includes(`data-i18n="${k}"`)) err("practice-areas.html", `"All Types of Work Handled" is missing ${k}`);
}

/* ---------- sitemap / robots / domain ---------- */
if (existsSync(join(ROOT, "sitemap.xml"))) {
  const sm = readFileSync(join(ROOT, "sitemap.xml"), "utf8");
  for (const loc of all(/<loc>([^<]+)<\/loc>/g, sm)) {
    const path = loc.replace("https://pandireassociates.in/", "") || "index.html";
    if (!existsSync(join(ROOT, path))) err("sitemap.xml", `URL has no file: ${loc}`);
  }
} else err(ROOT, "sitemap.xml missing");
if (!existsSync(join(ROOT, "robots.txt"))) err(ROOT, "robots.txt missing");
if (!existsSync(join(ROOT, "CNAME")) || readFileSync(join(ROOT, "CNAME"), "utf8").trim() !== "pandireassociates.in") err(ROOT, "CNAME must contain pandireassociates.in");

/* ---------- report ---------- */
for (const w of warnings) console.log(`warning  ${w}`);
for (const e of errors) console.log(`error    ${e}`);
console.log(`\nChecked ${pages.length} pages, ${enKeys.length} translation keys × ${LANGS.length} languages.`);
if (errors.length) { console.log(`${errors.length} error(s).`); process.exit(1); }
console.log("All checks passed.");
