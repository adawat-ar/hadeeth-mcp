import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchHadith, listCategories, descendants, hadithOfDay, stats } from '../src/core.js';

const top = (q) => searchHadith(q, { limit: 3 })[0]?.id;

test('الفهرس محمّل', () => {
  assert.ok(stats.hadiths > 3000);
  assert.equal(stats.withText, stats.hadiths);
});
test('بحث بالتشكيل والهمزات وبدونها', () => {
  assert.ok([4560, 66511].includes(top('إنما الأعمال بالنيات')));
  assert.ok([4560, 66511].includes(top('انما الاعمال بالنيات')));
  assert.equal(top('لَا تَغْضَبْ'), 4709);
});
test('بحث بجملة من وسط الحديث', () => {
  assert.ok(searchHadith('والكلمة الطيبة صدقة').length > 0);
});
test('التاء المربوطة والهاء', () => {
  assert.equal(top('تبسمك في وجه اخيك'), 66237);
});
test('لا يخترع: أقوال ليست في الموسوعة ترجع فاضي', () => {
  assert.equal(searchHadith('الجنة تحت أقدام الأمهات').length, 0);
  assert.equal(searchHadith('النظافة من الإيمان').length, 0);
});
test('بدون تكرار', () => {
  const r = searchHadith('إنما الأعمال بالنيات', { limit: 10 });
  assert.equal(new Set(r.map((x) => x.title)).size, r.length);
});
test('الحصر بالتصنيف', () => {
  const set = descendants(5);
  const r = searchHadith('الصلاة', { categoryId: 5, limit: 30 });
  assert.ok(r.length > 0);
  assert.ok(set.has(5));
});
test('التصنيفات الرئيسية 7', () => assert.equal(listCategories().length, 7));
test('حديث اليوم ثابت لنفس اليوم', () => {
  const d = new Date('2026-12-01T10:00:00Z');
  assert.equal(hadithOfDay(d).id, hadithOfDay(new Date('2026-12-01T20:00:00Z')).id);
});

test('بحث بالإنجليزي', () => {
  assert.equal(top('do not get angry'), 4709);
  assert.equal(top('religion is sincerity'), 4309);
  assert.ok([4560, 66511].includes(top('reward of deeds depends on intention')));
});
test('العنوان الإنجليزي يظهر مع النتيجة', () => {
  assert.equal(searchHadith('لا تغضب')[0].title_en, 'Do not get angry');
});
