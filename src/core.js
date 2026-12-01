// المنطق الأساسي: الفهرس المحلي + البحث + الاتصال بواجهة HadeethEnc
import { readFileSync, existsSync } from 'node:fs';
import { normalize, distance, isArabic, fixKeyboard } from 'arabic-match';
import { readdirSync } from 'node:fs';

const API = 'https://hadeethenc.com/api/v1';
const DATA = new URL('../data/', import.meta.url);
const load = (f, d) => (existsSync(new URL(f, DATA)) ? JSON.parse(readFileSync(new URL(f, DATA), 'utf8')) : d);

export const categories = load('categories.json', []);
const index = load('index.json', []);
const texts = load('texts.json', {});
// عناوين مترجمة: data/titles.<lang>.json
export const titleLangs = existsSync(DATA) ? readdirSync(DATA).map((f) => f.match(/^titles\.(\w+)\.json$/)?.[1]).filter(Boolean) : [];
const titles = Object.fromEntries(titleLangs.map((l) => [l, load(`titles.${l}.json`, {})]));
const textsEn = load('texts.en.json', {});
const catById = new Map(categories.map((c) => [c.id, c]));

export const ATTRIBUTION = 'المصدر: موسوعة الأحاديث النبوية HadeethEnc.com';
export const hadithUrl = (id, lang = 'ar') => `https://hadeethenc.com/${lang}/browse/hadith/${id}`;

// ---------- التطبيع والتقطيع ----------
const NORM = { diacritics: true, tatweel: true, alef: true, taMarbuta: true, alefMaqsura: true, hamza: true, punctuation: true, spaces: true, lowercase: true };
const norm = (s) => normalize(String(s || ''), NORM);
const STOP = new Set(['في', 'من', 'على', 'عن', 'الى', 'ان', 'او', 'ما', 'لا', 'ثم', 'قد', 'هو', 'هي', 'كان', 'قال', 'الله', 'صلي', 'عليه', 'وسلم', 'رسول', 'النبي', 'رضي', 'عنه', 'عنها', 'عنهما', 'يا', 'اذا', 'ذلك', 'هذا', 'التي', 'الذي', 'به', 'له', 'لم', 'كل']);
const EN_STOP = new Set(['the', 'a', 'an', 'of', 'to', 'and', 'in', 'is', 'he', 'his', 'who', 'that', 'for', 'on', 'with', 'be', 'it', 'by', 'if', 'or', 'from', 'at', 'as', 'him', 'them', 'they', 'what', 'will', 'has', 'have', 'whoever', 'messenger', 'allah', 'peace', 'blessings', 'upon', 'pleased', 'prophet', 'not', 'are', 'was', 'you', 'your', 'de', 'la', 'le', 'les', 'et', 'du', 'des']);
const PREFIXES = ['وبال', 'وال', 'بال', 'فال', 'كال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل'];
const SUFFIXES = ['هما', 'كم', 'هم', 'ها', 'نا', 'ه', 'ك'];
function stem(w) {
  if (!isArabic(w)) {
    if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
    if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
    return w;
  }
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
  const tr = {};
  for (const l of titleLangs) if (titles[l][h.id]) tr[l] = titles[l][h.id];
  return { id: h.id, title: h.t, tr, cats: h.c, grade: t.g, attribution: t.a, nTitle: title, nBody: body };
});
const postings = new Map(); // stem -> Map(docIdx -> weight)  — كل اللغات في فهرس واحد
const trNorm = []; // العناوين المترجمة مطبّعة لكل حديث
const enNorm = []; // النص الإنجليزي مطبّع
const docLen = [];
docs.forEach((d, i) => {
  const add = (w, wt) => {
    const s = stem(w);
    if (s.length < 2 || STOP.has(s) || EN_STOP.has(s)) return;
    let m = postings.get(s);
    if (!m) postings.set(s, (m = new Map()));
    m.set(i, Math.max(m.get(i) || 0, wt));
  };
  d.nTitle.split(' ').forEach((w) => add(w, 2));
  d.nBody.split(' ').forEach((w) => add(w, 1));
  trNorm[i] = Object.values(d.tr).map(norm);
  trNorm[i].forEach((t) => t.split(' ').forEach((w) => add(w, 2)));
  enNorm[i] = textsEn[d.id] ? norm(textsEn[d.id]) : '';
  if (enNorm[i]) enNorm[i].split(' ').forEach((w) => add(w, 1));
  docLen[i] = Math.max(d.nBody.split(' ').length, enNorm[i].split(' ').length);
});
const avgLen = docLen.reduce((a, b) => a + b, 0) / docLen.length;
const N = docs.length;
const idf = (v) => Math.log(1 + N / (postings.get(v)?.size || N));
const vocab = [...postings.keys()];

// تسامح حسب طول الكلمة (نفس فكرة arabic-match): الحروف المتشابهة (ض/ظ، ص/س، ط/ت، ث/س، ذ/ز...) تكلّف 0.5
function tolerance(len) {
  if (len <= 3) return 0.5; // القصيرة: حرف متشابه فقط
  if (len <= 6) return 1;
  return 2;
}
const expandCache = new Map();
function expand(qs) {
  if (expandCache.has(qs)) return expandCache.get(qs);
  const out = new Map([[qs, 1]]);
  if (qs.length >= 3 && isArabic(qs)) {
    for (const v of vocab) {
      if (v === qs || Math.abs(v.length - qs.length) > 1) continue;
      const tol = tolerance(Math.max(v.length, qs.length));
      const d = distance(qs, v, { confusable: true });
      if (d <= tol) out.set(v, d <= 0.5 ? 0.8 : 0.6);
    }
  } else if (qs.length >= 5) {
    for (const v of vocab) if (v !== qs && Math.abs(v.length - qs.length) <= 1 && distance(qs, v) <= 1) out.set(v, 0.6);
  }
  if (expandCache.size > 5000) expandCache.clear();
  expandCache.set(qs, out);
  return out;
}

export function searchHadith(query, opts = {}) {
  const r = searchCore(query, opts);
  // كيبورد غلط: كتب بالعربي والكيبورد إنجليزي (ghk jyqf ← لا تغضب)
  if (!r.length && !isArabic(query) && /[a-z;',.\[\]`]/i.test(query)) {
    const fixed = fixKeyboard(query, { to: 'ar' });
    if (fixed && fixed !== query) {
      const r2 = searchCore(fixed, opts);
      if (r2.length) return r2.map((x) => ({ ...x, correctedQuery: fixed }));
    }
  }
  return r;
}

function searchCore(query, { limit = 10, categoryId } = {}) {
  const q = norm(query);
  if (!q) return [];
  let qTokens = tokens(query).filter((w) => !STOP.has(w) && !EN_STOP.has(w));
  if (!qTokens.length) qTokens = tokens(query);
  const scores = new Map();
  const hits = new Map();
  const tokenSets = [];
  for (const w of qTokens) {
    const s = stem(w);
    const seen = new Map();
    const ex = expand(s);
    tokenSets.push(new Set(ex.keys()));
    for (const [v, f] of ex) {
      const p = postings.get(v);
      if (!p) continue;
      const w2 = idf(v);
      for (const [i, wt] of p) seen.set(i, Math.max(seen.get(i) || 0, wt * f * w2));
    }
    for (const [i, sc] of seen) {
      scores.set(i, (scores.get(i) || 0) + sc);
      hits.set(i, (hits.get(i) || 0) + 1);
    }
  }
  const need = qTokens.length <= 3 ? qTokens.length : Math.ceil(qTokens.length * 0.75);
  const catSet = categoryId ? descendants(categoryId) : null;
  const res = [];
  for (const [i, sc] of scores) {
    if (hits.get(i) < need) continue;
    const d = docs[i];
    if (catSet && !d.cats.some((c) => catSet.has(c))) continue;
    if (qTokens.length >= 2 && !near(i, tokenSets, need)) continue; // الكلمات لازم تكون متقاربة
    let score = sc / Math.sqrt(Math.max(1, docLen[i] / avgLen));
    if (qTokens.every((w) => d.nTitle.split(' ').some((t) => stem(t) === stem(w)))) score += 3;
    if (q.length >= 4 && d.nTitle.includes(q)) score += 10;
    else if (q.length >= 4 && trNorm[i].some((t) => t.includes(q))) score += 10;
    else if (q.length >= 4 && (d.nBody.includes(q) || enNorm[i].includes(q))) score += 6;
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

// هل تظهر كلمات البحث متقاربة (ضمن نافذة) في أحد حقول الحديث؟
function near(i, sets, need) {
  const span = sets.length * 2 + 8;
  const d = docs[i];
  for (const field of [d.nTitle, d.nBody, enNorm[i], ...trNorm[i]]) {
    if (!field) continue;
    const pos = [];
    field.split(' ').forEach((w, p) => {
      const st = stem(w);
      sets.forEach((set, k) => set.has(st) && pos.push([p, k]));
    });
    for (let a = 0; a < pos.length; a++) {
      const got = new Set();
      for (let b = a; b < pos.length && pos[b][0] - pos[a][0] <= span; b++) got.add(pos[b][1]);
      if (got.size >= need) return true;
    }
  }
  return false;
}

function summary(d) {
  return { id: d.id, title: d.title, title_en: d.tr.en || null, titles: d.tr, grade: d.grade || null, attribution: d.attribution || null, url: hadithUrl(d.id) };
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

export const stats = { titleLanguages: ['ar', ...titleLangs], hadiths: docs.length, withText: Object.keys(texts).length, categories: categories.length };
