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
