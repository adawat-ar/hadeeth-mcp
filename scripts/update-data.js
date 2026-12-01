// يحدّث data/ من واجهة HadeethEnc: التصنيفات، فهرس العناوين، ونصوص الأحاديث
// الاستخدام: npm run update-data   (يستغرق ~دقيقتين)
import fs from 'node:fs';
const B = 'https://hadeethenc.com/api/v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (u) => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u); if (r.ok) return r.json(); } catch {} await sleep(1500 * (i + 1)); } return null; };
const dir = new URL('../data/', import.meta.url);
fs.mkdirSync(dir, { recursive: true });

const cats = await j(`${B}/categories/list/?language=ar`);
if (!cats) throw new Error('تعذر جلب التصنيفات');
const map = new Map();
for (const c of cats) {
  for (let p = 1; ; p++) {
    const r = await j(`${B}/hadeeths/list/?language=ar&category_id=${c.id}&page=${p}&per_page=100`);
    if (!r) break;
    for (const h of r.data) {
      if (!map.has(h.id)) map.set(h.id, { id: +h.id, t: h.title, c: [] });
      const e = map.get(h.id);
      if (!e.c.includes(+c.id)) e.c.push(+c.id);
    }
    if (+r.meta.current_page >= +r.meta.last_page) break;
  }
}
const index = [...map.values()].sort((a, b) => a.id - b.id);
console.log('تصنيفات', cats.length, 'أحاديث', index.length);

const texts = {};
const q = [...index];
let done = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (q.length) {
    const h = q.shift();
    const d = await j(`${B}/hadeeths/one/?language=ar&id=${h.id}`);
    if (d) texts[h.id] = { x: d.hadeeth, a: d.attribution, g: d.grade };
    if (++done % 500 === 0) console.log(done);
  }
}));
fs.writeFileSync(new URL('categories.json', dir), JSON.stringify(cats.map((c) => ({ id: +c.id, title: c.title, count: +c.hadeeths_count, parent: c.parent_id ? +c.parent_id : null }))));
fs.writeFileSync(new URL('index.json', dir), JSON.stringify(index));
fs.writeFileSync(new URL('texts.json', dir), JSON.stringify(texts));
fs.writeFileSync(new URL('meta.json', dir), JSON.stringify({ updated: new Date().toISOString().slice(0, 10), hadiths: index.length, source: 'https://hadeethenc.com' }));
console.log('تم:', Object.keys(texts).length, 'نص');
