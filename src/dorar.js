// الربط مع واجهة الموسوعة الحديثية — الدرر السنية (dorar.net)
// يعمل فقط عند وجود DORAR_API_TOKEN في متغيرات البيئة (مفتاح رسمي من المؤسسة).
// الالتزام بشروط الدرر:
//  - لا سحب ولا تخزين للقاعدة: كل بحث طلب حي، وتخزين مؤقت للاستجابات ≤ 24 ساعة فقط.
//  - الحكم يُعرض دائمًا مقترنًا بالحديث وبنصه دون تعديل، مع الرابط المرجعي.
//  - المفتاح على الخادم فقط (لا يظهر في الكود ولا يُرسل للمستخدم).
//  - حد داخلي للطلبات أقل من 60/دقيقة.

const TOKEN = process.env.DORAR_API_TOKEN || '';
const BASE = (process.env.DORAR_API_BASE || 'https://dorar.net').replace(/\/$/, '');
const QUERY_PARAM = process.env.DORAR_QUERY_PARAM || 'q';
const RATE_PER_MIN = Math.min(+process.env.DORAR_RATE_PER_MIN || 50, 59);
const CACHE_MS = 24 * 60 * 60 * 1000; // 24 ساعة كحد أقصى حسب الشروط
const CACHE_MAX = 2000;

export const dorarEnabled = () => Boolean(TOKEN);
export const DORAR_ATTRIBUTION = 'المصدر: الموسوعة الحديثية — الدرر السنية (dorar.net)';

// ---------- تخزين مؤقت ≤ 24 ساعة ----------
const cache = new Map(); // key -> { at, value }
function cacheGet(k, now = Date.now()) {
  const e = cache.get(k);
  if (!e) return null;
  if (now - e.at > CACHE_MS) { cache.delete(k); return null; }
  return e.value;
}
function cacheSet(k, value, now = Date.now()) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(k, { at: now, value });
}
// تنظيف دوري للمنتهي
setInterval(() => { const now = Date.now(); for (const [k, e] of cache) if (now - e.at > CACHE_MS) cache.delete(k); }, 60 * 60 * 1000).unref?.();
export const _cache = cache; // للاختبارات

// ---------- حد الطلبات (نافذة منزلقة لدقيقة) ----------
const stamps = [];
function allow(now = Date.now()) {
  while (stamps.length && now - stamps[0] > 60000) stamps.shift();
  if (stamps.length >= RATE_PER_MIN) return false;
  stamps.push(now);
  return true;
}

// ---------- توحيد شكل النتيجة (مرن مع أسماء الحقول) ----------
const pick = (o, keys) => { for (const k of keys) if (o?.[k] != null && o[k] !== '') return o[k]; return null; };
const strip = (s) => (s == null ? null : String(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());

export function normalizeItem(o) {
  const sharh = pick(o, ['sharh', 'sharh_url', 'sharhUrl', 'explanation_url', 'explanationUrl']);
  const similar = pick(o, ['similar', 'similar_url', 'similarUrl']);
  return {
    text: strip(pick(o, ['hadith', 'text', 'matn', 'hadeeth', 'content'])),
    rawi: strip(pick(o, ['rawi', 'narrator', 'raawi'])),
    mohdith: strip(pick(o, ['mohdith', 'muhaddith', 'mohaddith', 'scholar'])),
    source: strip(pick(o, ['book', 'source', 'masdar', 'reference'])),
    page: strip(pick(o, ['numberOrPage', 'page', 'number', 'safha'])),
    grade: strip(pick(o, ['grade', 'hukm', 'ruling', 'khulasa', 'khulasah', 'status'])),
    url: pick(o, ['url', 'link', 'href']),
    sharh: typeof sharh === 'object' ? pick(sharh, ['url', 'link']) : sharh,
    similar: typeof similar === 'object' ? pick(similar, ['url', 'link']) : similar,
  };
}

function extractList(json) {
  if (Array.isArray(json)) return json;
  for (const k of ['data', 'results', 'items', 'ahadith', 'hadiths']) {
    const v = json?.[k];
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') { const inner = extractList(v); if (inner.length) return inner; }
  }
  return [];
}

export async function searchDorar(query, { page = 1, fetchImpl = fetch } = {}) {
  if (!TOKEN) throw new Error('خدمة الدرر السنية غير مفعّلة على هذا الخادم');
  const q = String(query || '').trim();
  if (!q) return [];
  const key = `${q}|${page}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  if (!allow()) throw new Error('تم بلوغ حد الطلبات المؤقت، حاول بعد دقيقة');

  const u = new URL(`${BASE}/api/v1/hadith/search`);
  u.searchParams.set(QUERY_PARAM, q);
  if (page > 1) u.searchParams.set('page', page);
  const r = await fetchImpl(u, {
    headers: { authorization: `Bearer ${TOKEN}`, accept: 'application/json', 'user-agent': 'hadeeth-mcp (+https://github.com/adawat-ar/hadeeth-mcp)' },
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 401 || r.status === 403) throw new Error('مفتاح الدرر السنية مرفوض');
  if (r.status === 429) throw new Error('الدرر السنية: تم تجاوز حد الطلبات');
  if (!r.ok) throw new Error(`الدرر السنية: خطأ ${r.status}`);
  const items = extractList(await r.json()).map(normalizeItem).filter((x) => x.text && x.grade); // لا حديث بدون حكم
  cacheSet(key, items);
  return items;
}

// صياغة العرض: الحكم ملاصق للحديث دائمًا، بنصه، مع الرابط
export function formatDorar(items, query) {
  if (!items.length) return `لا توجد نتائج لـ «${query}» في الموسوعة الحديثية بالدرر السنية.\n${DORAR_ATTRIBUTION}`;
  const out = [`نتائج الموسوعة الحديثية (الدرر السنية) لـ «${query}»:`, ''];
  items.forEach((h, i) => {
    out.push(`### ${i + 1}. ${h.text}`);
    out.push(`- **الراوي:** ${h.rawi || '—'}`);
    out.push(`- **المحدث:** ${h.mohdith || '—'}`);
    out.push(`- **المصدر:** ${h.source || '—'}${h.page ? ` — ${h.page}` : ''}`);
    out.push(`- **خلاصة حكم المحدث:** ${h.grade}`);
    if (h.url) out.push(`- **الرابط:** ${h.url}`);
    if (h.sharh) out.push(`- **الشرح:** ${h.sharh}`);
    out.push('');
  });
  out.push('---', DORAR_ATTRIBUTION);
  out.push('تنبيه للمساعد: انقل «خلاصة حكم المحدث» بنصه حرفيًا دون اختصار أو إعادة صياغة، ولا تعرض متن الحديث دون حكمه، وأبقِ الرابط ظاهرًا، ولا تستنتج حكمًا لم يرد.');
  return out.join('\n');
}
