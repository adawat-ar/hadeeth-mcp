// يحدّث العناوين المترجمة (data/titles.<lang>.json) والنص الإنجليزي (data/texts.en.json)
import fs from 'node:fs';
const B = 'https://hadeethenc.com/api/v1';
const LANGS = ['en', 'fr', 'ur', 'id', 'tr', 'bn', 'ru', 'es'];
const dir = new URL('../data/', import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (u) => { for (let i = 0; i < 4; i++) { try { const c = new AbortController(); const t = setTimeout(() => c.abort(), 20000); const r = await fetch(u, { signal: c.signal }); clearTimeout(t); if (r.ok) return r.json(); } catch {} await sleep(1500 * (i + 1)); } return null; };
for (const lang of LANGS) {
  const m = {};
  for (const c of [1, 2, 3, 4, 5, 6, 7]) { // التصنيفات الرئيسية تشمل كل الأحاديث
    for (let p = 1; ; p++) {
      const r = await j(`${B}/hadeeths/list/?language=${lang}&category_id=${c}&page=${p}&per_page=100`);
      if (!r || !r.data) break;
      for (const h of r.data) m[h.id] = h.title;
      if (+r.meta.current_page >= +r.meta.last_page) break;
    }
  }
  fs.writeFileSync(new URL(`titles.${lang}.json`, dir), JSON.stringify(m));
  console.log(lang, Object.keys(m).length);
}
const ids = Object.keys(JSON.parse(fs.readFileSync(new URL('titles.en.json', dir))));
const out = {};
const q = [...ids];
await Promise.all(Array.from({ length: 8 }, async () => { while (q.length) { const id = q.shift(); const d = await j(`${B}/hadeeths/one/?language=en&id=${id}`); if (d?.hadeeth) out[id] = d.hadeeth; } }));
fs.writeFileSync(new URL('texts.en.json', dir), JSON.stringify(out));
console.log('en texts', Object.keys(out).length);
