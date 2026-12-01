// المنطق الأساسي: الفهرس المحلي + البحث + الاتصال بواجهة HadeethEnc
import { readFileSync, existsSync } from 'node:fs';
import { normalize, distance } from 'arabic-match';

const API = 'https://hadeethenc.com/api/v1';
const DATA = new URL('../data/', import.meta.url);
const load = (f, d) => (existsSync(new URL(f, DATA)) ? JSON.parse(readFileSync(new URL(f, DATA), 'utf8')) : d);

export const categories = load('categories.json', []);
const index = load('index.json', []);
const texts = load('texts.json', {});
const catById = new Map(categories.map((c) => [c.id, c]));

export const ATTRIBUTION = 'المصدر: موسوعة الأحاديث النبوية HadeethEnc.com';
export const hadithUrl = (id, lang = 'ar') => `https://hadeethenc.com/${lang}/browse/hadith/${id}`;

// ---------- التطبيع والتقطيع ----------
const NORM = { diacritics: true, tatweel: true, alef: true, taMarbuta: true, alefMaqsura: true, hamza: true, punctuation: true, spaces: true };
const norm = (s) => normalize(String(s || ''), NORM);
const STOP = new Set(['في', 'من', 'على', 'عن', 'الى', 'ان', 'او', 'ما', 'لا', 'ثم', 'قد', 'هو', 'هي', 'كان', 'قال', 'الله', 'صلي', 'عليه', 'وسلم', 'رسول', 'النبي', 'رضي', 'عنه', 'عنها', 'عنهما', 'يا', 'اذا', 'ذلك', 'هذا', 'التي', 'الذي', 'به', 'له', 'لم', 'كل']);
const PREFIXES = ['وبال', 'وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل'];
const SUFFIXES = ['هما', 'كم', 'هم', 'ها', 'نا', 'ه', 'ك'];
function stem(w) {
  for (const p of PREFIXES) if (w.startsWith(p) && w.length - p.length >= 3) { w = w.slice(p.length); break; }
  for (const s of SUFFIXES) if (w.endsWith(s) && w.length - s.length >= 3) { w = w.slice(0, -s.length); break; }
  return w;
}
const tokens = (s) => norm(s).split(' ').filter(Boolean);

// ---------- بناء الفهرس العكسي (مرة وحدة عند التشغيل) ----------
const docs = index.map((h) => {
  const t = texts[h.id] || {};
  const title = norm(h.t);
  const body = norm(t.x || '');
  return { id: h.id, title: h.t, cats: h.c, grade: t.g, attribution: t.a, nTitle: title, nBody: body };
});
const postings = new Map(); // stem -> Map(docIdx -> weight)
docs.forEach((d, i) => {
  const add = (w, wt) => {
    const s = stem(w);
    if (s.length < 2) return;
    let m = postings.get(s);
    if (!m) postings.set(s, (m = new Map()));
    m.set(i, Math.max(m.get(i) || 0, wt));
  };
  d.nTitle.split(' ').forEach((w) => add(w, 2));
  d.nBody.split(' ').forEach((w) => add(w, 1));
});
const vocab = [...postings.keys()];

function expand(qs) {
  // الكلمة نفسها + الكلمات القريبة إملائيًا (للكلمات 5 حروف وفوق)
  const out = new Map([[qs, 1]]);
  if (qs.length >= 5) {
    for (const v of vocab) {
      if (v !== qs && Math.abs(v.length - qs.length) <= 1 && distance(qs, v, { confusable: true }) <= 1) out.set(v, 0.6);
    }
  }
  return out;
}

export function searchHadith(query, { limit = 10, categoryId } = {}) {
  const q = norm(query);
  if (!q) return [];
  let qTokens = tokens(query).filter((w) => !STOP.has(w));
  if (!qTokens.length) qTokens = tokens(query);
  const scores = new Map();
  const hits = new Map();
  for (const w of qTokens) {
    const s = stem(w);
    const seen = new Map();
    for (const [v, f] of expand(s)) {
      const p = postings.get(v);
      if (!p) continue;
      for (const [i, wt] of p) seen.set(i, Math.max(seen.get(i) || 0, wt * f));
    }
    for (const [i, sc] of seen) {
      scores.set(i, (scores.get(i) || 0) + sc);
      hits.set(i, (hits.get(i) || 0) + 1);
    }
  }
  const need = qTokens.length <= 2 ? qTokens.length : Math.ceil(qTokens.length * 0.7);
  const catSet = categoryId ? descendants(categoryId) : null;
  const res = [];
  for (const [i, sc] of scores) {
    if (hits.get(i) < need) continue;
    const d = docs[i];
    if (catSet && !d.cats.some((c) => catSet.has(c))) continue;
    let score = sc;
    if (qTokens.every((w) => d.nTitle.split(' ').some((t) => stem(t) === stem(w)))) score += 3;
    if (q.length >= 4 && d.nTitle.includes(q)) score += 10;
    else if (q.length >= 4 && d.nBody.includes(q)) score += 6;
    res.push({ d, score });
  }
  res.sort((a, b) => b.score - a.score || a.d.nTitle.length - b.d.nTitle.length || a.d.id - b.d.id);
  const seenTitles = new Set();
  const out = [];
  for (const { d } of res) {
    if (seenTitles.has(d.nTitle)) continue; // نفس الحديث مكرر في الموسوعة
    seenTitles.add(d.nTitle);
    out.push(summary(d));
    if (out.length >= limit) break;
  }
  return out;
}

function summary(d) {
  return { id: d.id, title: d.title, grade: d.grade || null, attribution: d.attribution || null, url: hadithUrl(d.id) };
}

export function descendants(id) {
  const set = new Set([+id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of categories) if (c.parent && set.has(c.parent) && !set.has(c.id)) { set.add(c.id); grew = true; }
  }
  return set;
}

export function listCategories(parentId = null) {
  return categories.filter((c) => (parentId ? c.parent === +parentId : !c.parent)).map((c) => ({ id: c.id, title: c.title, count: c.count, hasChildren: categories.some((x) => x.parent === c.id) }));
}

export function categoryPath(id) {
  const out = [];
  let c = catById.get(+id);
  while (c) { out.unshift(c.title); c = catById.get(c.parent); }
  return out.join(' ← ');
}

export function randomHadith() {
  return summary(docs[Math.floor(Math.random() * docs.length)]);
}

export function hadithOfDay(date = new Date()) {
  const key = Math.floor(date.getTime() / 86400000);
  return summary(docs[(key * 2654435761) % docs.length >>> 0]);
}

// ---------- الواجهة الحية ----------
async function api(path, params) {
  const u = new URL(API + path);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { 'user-agent': 'hadeeth-mcp (+https://github.com/adawat-ar/hadeeth-mcp)' } });
  if (!r.ok) throw new Error(`HadeethEnc API ${r.status}`);
  return r.json();
}

export async function getHadith(id, language = 'ar') {
  const h = await api('/hadeeths/one/', { id, language });
  if (!h || !h.id) throw new Error('الحديث غير موجود');
  return h;
}

export async function listByCategory(categoryId, { page = 1, perPage = 20, language = 'ar' } = {}) {
  const r = await api('/hadeeths/list/', { language, category_id: categoryId, page, per_page: perPage });
  return { items: r.data.map((h) => ({ id: +h.id, title: h.title, url: hadithUrl(h.id, language) })), page: +r.meta.current_page, lastPage: +r.meta.last_page, total: +r.meta.total_items };
}

export async function languages() {
  return api('/languages', {});
}

export const stats = { hadiths: docs.length, withText: Object.keys(texts).length, categories: categories.length };
