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

// حقول الاستجابة الرسمية: id, text, narrator, muhaddith, source, page_or_number, grade, degree, takhrij, url, services{sharh,similar,osoul}
export function normalizeItem(o) {
  const sv = o?.services || {};
  return {
    id: o?.id ?? null,
    text: strip(pick(o, ['text', 'hadith', 'matn'])),
    rawi: strip(pick(o, ['narrator', 'rawi'])),
    mohdith: strip(pick(o, ['muhaddith', 'mohdith'])),
    source: strip(pick(o, ['source', 'book'])),
    page: strip(pick(o, ['page_or_number', 'numberOrPage'])),
    grade: strip(pick(o, ['grade', 'hukm'])), // يُنقل كما هو حرفيًا
    degree: o?.degree ?? null,
    takhrij: strip(pick(o, ['takhrij'])),
    url: pick(o, ['url']),
    sharh: sv.sharh || null,
    similar: sv.similar || null,
    osoul: sv.osoul || null,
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

// المعاملات الرسمية: q (2-200 حرف، مطلوب)، limit (1-20)، degree (1..4 مفصولة بفاصلة)، in (hadith|sharh)، match (any|all|phrase)
function headers() {
  return { authorization: `Bearer ${TOKEN}`, accept: 'application/json', 'user-agent': 'hadeeth-mcp (+https://github.com/adawat-ar/hadeeth-mcp)' };
}
async function throwFor(r) {
  const msg = {
    401: 'مفتاح الدرر السنية مفقود أو غير صالح أو منتهي (token_missing/token_invalid)',
    403: 'الحساب موقوف أو لا يملك صلاحية هذه الخدمة (client_disabled/encyclopedia_not_allowed)',
    404: 'غير موجود (not_found)',
    422: 'معامل ناقص أو خارج الحدود (invalid_request) — نص البحث من 2 إلى 200 حرف',
    429: 'تم تجاوز حد الطلبات في الدقيقة (rate_limit_exceeded)، حاول بعد دقيقة',
    503: 'خدمة البحث في الدرر السنية متوقفة مؤقتًا (service_unavailable)',
  }[r.status];
  throw new Error(`الدرر السنية: ${msg || `خطأ ${r.status}`}`);
}

export async function searchDorar(query, { limit = 10, degree, match = 'all', inField = 'hadith', fetchImpl = fetch } = {}) {
  if (!TOKEN) throw new Error('خدمة الدرر السنية غير مفعّلة على هذا الخادم');
  const q = String(query || '').trim().slice(0, 200);
  if (q.length < 2) return [];
  const key = [q, limit, degree || '', match, inField].join('|');
  const hit = cacheGet(key);
  if (hit) return hit;
  if (!allow()) throw new Error('تم بلوغ حد الطلبات المؤقت، حاول بعد دقيقة');

  const u = new URL(`${BASE}/api/v1/hadith/search`);
  u.searchParams.set(QUERY_PARAM, q);
  u.searchParams.set('limit', Math.max(1, Math.min(20, limit)));
  if (degree) u.searchParams.set('degree', degree);
  if (match && match !== 'all') u.searchParams.set('match', match);
  if (inField && inField !== 'hadith') u.searchParams.set('in', inField);
  const r = await fetchImpl(u, {
    headers: { authorization: `Bearer ${TOKEN}`, accept: 'application/json', 'user-agent': 'hadeeth-mcp (+https://github.com/adawat-ar/hadeeth-mcp)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) {
    let code = '';
    try { const e = await r.json(); code = e?.error?.code || e?.code || e?.error || ''; } catch {}
    const msg = {
      401: 'مفتاح الدرر السنية مفقود أو غير صالح أو منتهي (token_missing/token_invalid)',
      403: 'الحساب موقوف أو لا يملك صلاحية الموسوعة الحديثية (client_disabled/encyclopedia_not_allowed)',
      422: 'معامل ناقص أو خارج الحدود (invalid_request) — نص البحث من 2 إلى 200 حرف',
      429: 'تم تجاوز حد الطلبات في الدقيقة (rate_limit_exceeded)، حاول بعد دقيقة',
      503: 'خدمة البحث في الدرر السنية متوقفة مؤقتًا (service_unavailable)',
    }[r.status];
    throw new Error(`الدرر السنية: ${msg || `خطأ ${r.status}`}${code && typeof code === 'string' && !msg ? ` (${code})` : ''}`);
  }
  const items = extractList(await r.json()).map(normalizeItem).filter((x) => x.text && x.grade); // لا حديث بدون حكم
  cacheSet(key, items);
  return items;
}

// ---------- بطاقة الحديث: GET /api/v1/hadith/{id}?include=sharh,osoul,similar ----------
// كل قيمة include تحتاج صلاحية مستقلة من الإدارة؛ نطلب ما في DORAR_INCLUDE، وإن رُفض (include_not_allowed) نعيد بدونها.
const INCLUDE = (process.env.DORAR_INCLUDE || 'sharh,osoul,similar').split(',').map((x) => x.trim()).filter(Boolean);

export async function getDorarHadith(id, { include = INCLUDE, fetchImpl = fetch } = {}) {
  if (!TOKEN) throw new Error('خدمة الدرر السنية غير مفعّلة على هذا الخادم');
  const hid = String(id || '').trim();
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(hid)) throw new Error('معرّف الحديث غير صالح');
  const key = `card|${hid}|${include.join(',')}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  if (!allow()) throw new Error('تم بلوغ حد الطلبات المؤقت، حاول بعد دقيقة');
  const u = new URL(`${BASE}/api/v1/hadith/${encodeURIComponent(hid)}`);
  if (include.length) u.searchParams.set('include', include.join(','));
  const r = await fetchImpl(u, { headers: headers(), signal: AbortSignal.timeout(15000) });
  if (r.status === 403 && include.length) {
    let code = '';
    try { const e = await r.json(); code = JSON.stringify(e); } catch {}
    if (code.includes('include_not_allowed')) return getDorarHadith(hid, { include: [], fetchImpl });
  }
  if (r.status === 404) throw new Error('لا يوجد حديث بهذا المعرّف في الدرر السنية');
  if (!r.ok) await throwFor(r);
  const json = await r.json();
  const d = json?.data || {};
  const card = {
    ...normalizeItem(d),
    sharhText: typeof d.sharh === 'string' ? strip(d.sharh) : null,
    osoul: Array.isArray(d.osoul) ? d.osoul.map((x) => String(x)) : [],
    similarList: Array.isArray(d.similar) ? d.similar.map(normalizeItem).filter((x) => x.text && x.grade) : [],
  };
  if (!card.text || !card.grade) throw new Error('البطاقة بلا نص أو حكم');
  cacheSet(key, card);
  return card;
}

export function formatDorarCard(c) {
  const out = [`## ${c.text}`, ''];
  out.push(`- **الراوي:** ${c.rawi || '—'}`);
  out.push(`- **المحدث:** ${c.mohdith || '—'}`);
  out.push(`- **المصدر:** ${c.source || '—'}${c.page ? ` — ${c.page}` : ''}`);
  out.push(`- **خلاصة حكم المحدث:** ${c.grade}`);
  if (c.takhrij) out.push(`- **التخريج:** ${c.takhrij}`);
  if (c.url) out.push(`- **الرابط:** ${c.url}`);
  if (c.sharhText) out.push('', '### الشرح (من الدرر السنية)', c.sharhText);
  if (c.osoul.length) out.push('', '### أصول الحديث', ...c.osoul.map((x) => `- ${x.replace(/\n/g, ' ')}`));
  if (c.similarList.length) {
    out.push('', '### أحاديث مشابهة');
    c.similarList.forEach((h) => out.push(`- ${h.text} — **${h.mohdith || ''}**، ${h.source || ''}${h.page ? ` (${h.page})` : ''} — **الحكم:** ${h.grade}${h.url ? ` — ${h.url}` : ''}`));
  }
  out.push('', '---', DORAR_ATTRIBUTION);
  out.push('تنبيه للمساعد: انقل الأحكام بنصها حرفيًا دون اختصار، ولا تعرض متنًا بدون حكمه، وأبقِ الروابط ظاهرة.');
  return out.join('\n');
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
    if (h.takhrij) out.push(`- **التخريج:** ${h.takhrij}`);
    if (h.url) out.push(`- **الرابط:** ${h.url}`);
    if (h.sharh) out.push(`- **الشرح:** ${h.sharh}`);
    if (h.similar) out.push(`- **أحاديث مشابهة:** ${h.similar}`);
    out.push('');
  });
  out.push('---', DORAR_ATTRIBUTION);
  out.push('تنبيه للمساعد: انقل «خلاصة حكم المحدث» بنصه حرفيًا دون اختصار أو إعادة صياغة، ولا تعرض متن الحديث دون حكمه، وأبقِ الرابط ظاهرًا، ولا تستنتج حكمًا لم يرد.');
  return out.join('\n');
}
