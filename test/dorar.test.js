import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DORAR_API_TOKEN = 'test-token';
const d = await import('../src/dorar.js?t=1');

// مطابق لمثال الاستجابة الرسمي في dorar.net/api-services/hadith
const sample = { meta: { query: 'النية', in: 'hadith', limit: 2, returned: 2 }, data: [
  { id: '45wXAdej', text: 'إنما الأعمال بالنيات، وإنما لكل امرئ ما نوى', narrator: 'عمر بن الخطاب', muhaddith: 'البخاري', source: 'صحيح البخاري', page_or_number: '1', grade: '[صحيح]', degree: 1,
    takhrij: 'أخرجه أبو داود (2201)', url: 'https://dorar.net/h/45wXAdej', services: { sharh: 'https://dorar.net/hadith/sharh/3429', similar: 'https://dorar.net/h/45wXAdej?sims=1' }, includes: ['similar'] },
  { id: 'x2', text: 'حديث بدون حكم', narrator: 'أبو هريرة' },
] };
const okFetch = (calls) => async (u, opts) => { calls.push({ u: String(u), opts }); return { ok: true, status: 200, json: async () => sample }; };

test('يطلب الواجهة بالمفتاح ويرجع النتائج الموحدة', async () => {
  const calls = [];
  const r = await d.searchDorar('النية', { degree: '1,2', match: 'phrase', fetchImpl: okFetch(calls) });
  assert.equal(calls.length, 1);
  const u = new URL(calls[0].u);
  assert.equal(u.origin + u.pathname, 'https://dorar.net/api/v1/hadith/search');
  assert.equal(u.searchParams.get('q'), 'النية');
  assert.equal(u.searchParams.get('degree'), '1,2');
  assert.equal(u.searchParams.get('match'), 'phrase');
  assert.equal(calls[0].opts.headers.authorization, 'Bearer test-token');
  assert.equal(r[0].grade, '[صحيح]');
  assert.equal(r[0].mohdith, 'البخاري');
  assert.equal(r[0].rawi, 'عمر بن الخطاب');
  assert.equal(r[0].sharh, 'https://dorar.net/hadith/sharh/3429');
});
test('لا يعرض حديثًا بدون حكم', async () => {
  const r = await d.searchDorar('حديث آخر', { fetchImpl: okFetch([]) });
  assert.equal(r.length, 1);
});
test('التخزين المؤقت: نفس البحث لا يرسل طلبًا ثانيًا', async () => {
  const calls = [];
  await d.searchDorar('تكرار', { fetchImpl: okFetch(calls) });
  await d.searchDorar('تكرار', { fetchImpl: okFetch(calls) });
  assert.equal(calls.length, 1);
});
test('التخزين المؤقت لا يتجاوز 24 ساعة', async () => {
  const calls = [];
  await d.searchDorar('قديم', { fetchImpl: okFetch(calls) });
  d._cache.get([...d._cache.keys()].find((k) => k.startsWith('قديم|'))).at -= 25 * 3600 * 1000;
  await d.searchDorar('قديم', { fetchImpl: okFetch(calls) });
  assert.equal(calls.length, 2);
});
test('العرض: الحكم والرابط والمصدر ملاصقة للحديث', () => {
  const out = d.formatDorar([d.normalizeItem(sample.data[0])], 'النظافة');
  assert.match(out, /خلاصة حكم المحدث:\*\* \[صحيح\]/);
  assert.match(out, /https:\/\/dorar\.net\/h\/45wXAdej/);
  assert.match(out, /التخريج:\*\* أخرجه أبو داود/);
  assert.match(out, /الدرر السنية/);
});
test('المفتاح المرفوض يرجع رسالة واضحة', async () => {
  await assert.rejects(d.searchDorar('مرفوض', { fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }) }), /غير صالح/);
});
test('رسائل الأخطاء الرسمية', async () => {
  await assert.rejects(d.searchDorar('محجوب', { fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({}) }) }), /صلاحية/);
  await assert.rejects(d.searchDorar('متوقف', { fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }) }), /متوقفة/);
});

const card = { meta: {}, data: { id: 'zCStSUO3', text: 'دخل علي رسول الله ﷺ وعندي جاريتان تغنيان', narrator: 'عائشة أم المؤمنين', muhaddith: 'البخاري', source: 'صحيح البخاري', page_or_number: '2906', grade: '[صحيح]', takhrij: 'أخرجه البخاري (2906)، ومسلم (892)', degree: 1,
  sharh: 'كان رسول الله ﷺ خير الناس لأهل بيته', osoul: ['حدثنا إسماعيل [صحيح البخاري] (4/39)\n2906'],
  similar: [{ id: 'uuRaADn2', text: 'دخل الحبشة يلعبون', narrator: 'عائشة', muhaddith: 'ابن حجر العسقلاني', source: 'فتح الباري', page_or_number: '2/515', grade: 'إسناده صحيح', degree: 2, url: 'https://dorar.net/h/uuRaADn2' }],
  url: 'https://dorar.net/h/zCStSUO3' } };

test('بطاقة الحديث: الشرح والأصول والمشابهة', async () => {
  const calls = [];
  const c = await d.getDorarHadith('zCStSUO3', { fetchImpl: async (u) => { calls.push(String(u)); return { ok: true, status: 200, json: async () => card }; } });
  assert.match(calls[0], /\/api\/v1\/hadith\/zCStSUO3\?include=sharh%2Cosoul%2Csimilar/);
  assert.equal(c.grade, '[صحيح]');
  assert.equal(c.sharhText, 'كان رسول الله ﷺ خير الناس لأهل بيته');
  assert.equal(c.similarList[0].grade, 'إسناده صحيح');
  const out = d.formatDorarCard(c);
  assert.match(out, /أحاديث مشابهة/);
  assert.match(out, /dorar\.net\/h\/zCStSUO3/);
});
test('include مرفوض: يعيد الطلب بدونه', async () => {
  const calls = [];
  const f = async (u) => {
    calls.push(String(u));
    if (String(u).includes('include')) return { ok: false, status: 403, json: async () => ({ error: { code: 'include_not_allowed' } }) };
    return { ok: true, status: 200, json: async () => ({ data: { ...card.data, sharh: undefined, osoul: undefined, similar: undefined } }) };
  };
  const c = await d.getDorarHadith('abc123x', { fetchImpl: f });
  assert.equal(calls.length, 2);
  assert.equal(c.sharhText, null);
});
test('معرّف غير صالح يُرفض قبل الطلب', async () => {
  await assert.rejects(d.getDorarHadith('../etc'), /غير صالح/);
});
test('404 رسالة واضحة', async () => {
  await assert.rejects(d.getDorarHadith('nothere1', { include: [], fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) }), /لا يوجد/);
});
