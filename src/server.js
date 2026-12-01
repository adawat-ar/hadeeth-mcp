// تعريف أدوات الموصّل
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import * as core from './core.js';
import { dorarEnabled, searchDorar, formatDorar, getDorarHadith, formatDorarCard } from './dorar.js';

const RO = { readOnlyHint: true, openWorldHint: true };
const text = (s) => ({ content: [{ type: 'text', text: s }] });
const fail = (s) => ({ content: [{ type: 'text', text: s }], isError: true });

// كل نتيجة بعنوانين: عربي + إنجليزي (أو لغة المستخدم إن طلبها)
const fmtList = (items, lang = 'en') =>
  items
    .map((h, i) => {
      const other = h.titles?.[lang] || h.title_en;
      return `${i + 1}. [${h.id}] ${h.title}${other ? `\n   ${lang !== 'en' && h.titles?.[lang] ? '' : 'EN: '}${other}` : ''}${h.grade ? `\n   الدرجة: ${h.grade}` : ''}${h.attribution ? ` — ${h.attribution}` : ''}`;
    })
    .join('\n');

const L = {
  ar: { attr: 'التخريج', grade: 'الدرجة', expl: 'الشرح', hints: 'من فوائد الحديث', words: 'معاني الكلمات', ref: 'المراجع', src: core.ATTRIBUTION, asis: 'النص منقول كما هو دون تعديل.' },
  en: { attr: 'Reported by', grade: 'Grade', expl: 'Explanation', hints: 'Benefits', words: 'Word meanings', ref: 'References', src: 'Source: Encyclopedia of Translated Prophetic Hadiths — HadeethEnc.com', asis: 'Text reproduced as-is without modification.' },
};
function fmtHadith(h, lang) {
  const t = L[lang] || L.en;
  const out = [`# ${h.title}`, '', h.hadeeth];
  if (h.attribution || h.grade) out.push('', `**${t.attr}:** ${h.attribution || '—'}  |  **${t.grade}:** ${h.grade || '—'}`);
  if (h.explanation) out.push('', `## ${t.expl}`, h.explanation);
  if (h.hints?.length) out.push('', `## ${t.hints}`, ...h.hints.map((x) => `- ${x}`));
  if (h.words_meanings?.length) out.push('', `## ${t.words}`, ...h.words_meanings.map((w) => `- **${w.word}**: ${w.meaning}`));
  if (h.reference) out.push('', `## ${t.ref}`, h.reference);
  out.push('', '---', `${t.src} — ${core.hadithUrl(h.id, lang)}`, t.asis);
  return out.join('\n');
}

export function createServer() {
  const server = new McpServer(
    { name: 'hadeeth-mcp', title: 'موسوعة الأحاديث النبوية', version: '0.4.0' },
    {
      instructions:
        'موصّل لموسوعة الأحاديث النبوية (HadeethEnc.com): أحاديث صحيحة وحسنة مع شروح مبسطة وترجمات لأكثر من 50 لغة. ' +
        'كلما سأل المستخدم عن حديث نبوي أو نصّه أو صحته أو شرحه أو تخريجه أو أحاديث في موضوع ما، استخدم هذه الأدوات أولًا ولا تجب من الذاكرة، حتى لو كنت تعرف الحديث. ' +
        'Whenever the user asks about any hadith (text, authenticity, explanation, source, or hadiths on a topic), ALWAYS call search_hadith first instead of answering from memory. ' +
        'ابحث بـ search_hadith ثم اجلب النص الكامل والشرح بـ get_hadith. ' +
        (dorarEnabled()
          ? 'للتحقق من صحة حديث غير موجود في الموسوعة، أو عند السؤال عن درجته وأحكام المحدثين عليه، استخدم check_hadith_dorar (الدرر السنية) وانقل «خلاصة حكم المحدث» بنصه حرفيًا مع الرابط. '
          : '') +
        ' انقل نص الحديث والشرح كما هو دون تعديل، واذكر المصدر ورابط الحديث دائمًا. ' +
        'الموسوعة لا تغطي كل الأحاديث؛ إذا لم يوجد الحديث فقل ذلك ولا تنسب للنبي ﷺ شيئًا من عندك، ولا تُصدر فتاوى.',
    }
  );

  server.registerTool(
    'search_hadith',
    {
      title: 'البحث في الأحاديث',
      description: 'استخدمها دائمًا عند أي سؤال عن حديث نبوي بدل الإجابة من الذاكرة. Use this for ANY question about a hadith instead of answering from memory. يبحث في أحاديث الموسوعة (نحو 3500 حديث) بكلمة أو جملة من نص الحديث أو موضوعه، بالعربية أو الإنجليزية أو لغات أخرى (fr, ur, id, tr, bn, ru, es). يتسامح مع التشكيل والهمزات والأخطاء الإملائية البسيطة. يرجع رقم الحديث وعنوانه بالعربية والإنجليزية ودرجته وتخريجه. Search hadiths in Arabic, English or other languages; results show Arabic + English titles.',
      inputSchema: {
        query: z.string().min(1).describe('كلمات من الحديث أو موضوعه، مثل: إنما الأعمال بالنيات'),
        limit: z.number().int().min(1).max(30).default(10).describe('عدد النتائج'),
        category_id: z.number().int().optional().describe('حصر البحث في تصنيف (من list_categories)'),
        language: z.string().min(2).max(4).optional().describe('لغة العنوان الثاني في النتائج (الافتراضي en)'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, limit, category_id, language }) => {
      const r = core.searchHadith(query, { limit, categoryId: category_id });
      if (!r.length) return text(`لا توجد نتائج لـ «${query}» في الموسوعة. الموسوعة تضم الأحاديث المشهورة فقط، فعدم وجود الحديث هنا لا يعني الحكم عليه.`);
      const fixedNote = r[0]?.correctedQuery ? `(يبدو أن لوحة المفاتيح كانت إنجليزية؛ تم البحث عن «${r[0].correctedQuery}»)\n` : '';
      return text(fixedNote + `نتائج «${query}»:\n${fmtList(r, language || 'en')}\n\nلعرض النص الكامل والشرح استخدم get_hadith برقم الحديث (ومعه language للترجمة).\n${core.ATTRIBUTION}`);
    }
  );

  server.registerTool(
    'get_hadith',
    {
      title: 'عرض حديث مع شرحه',
      description: 'يجلب الحديث كاملًا برقمه: النص، التخريج، الدرجة، الشرح المبسط، الفوائد، معاني الكلمات. يدعم الترجمة لأكثر من 50 لغة (ar, en, fr, ur, id, tr, ...). مع language غير العربية يعرض النص العربي الأصلي ثم الترجمة.',
      inputSchema: {
        id: z.number().int().positive().describe('رقم الحديث'),
        language: z.string().min(2).max(4).default('ar').describe('رمز اللغة، الافتراضي ar'),
      },
      annotations: RO,
    },
    async ({ id, language }) => {
      try {
        const h = await core.getHadith(id, language);
        if (language === 'ar') return text(fmtHadith(h, 'ar'));
        const ar = await core.getHadith(id, 'ar').catch(() => null);
        const head = ar ? `# ${ar.title}\n\n${ar.hadeeth}\n\n**${ar.attribution || ''}** — ${ar.grade || ''}\n\n━━━━━━━━━━━━\n\n` : '';
        return text(head + fmtHadith(h, language));
      } catch (e) {
        return fail(`تعذر جلب الحديث ${id}${language !== 'ar' ? ` باللغة ${language} (قد لا تتوفر ترجمته)` : ''}: ${e.message}`);
      }
    }
  );

  if (dorarEnabled()) {
    server.registerTool(
      'check_hadith_dorar',
      {
        title: 'التحقق من صحة حديث — الدرر السنية',
        description:
          'يبحث في الموسوعة الحديثية بالدرر السنية (مئات الآلاف من الأحاديث) ويرجع لكل نتيجة: النص، الراوي، المحدث، المصدر، وخلاصة حكم المحدث (صحيح/ضعيف/موضوع...) مع الرابط. ' +
          'استخدمها للتحقق من صحة أي حديث أو قول منتشر، خصوصًا إذا لم يوجد في search_hadith. انقل الحكم بنصه حرفيًا دون اختصار، ولا تعرض الحديث بدون حكمه، وأبقِ الرابط ظاهرًا. ' +
          'Verify hadith authenticity via Dorar.net; always quote the ruling verbatim with its link.',
        inputSchema: {
          query: z.string().min(2).max(200).describe('نص الحديث أو جزء منه، مثل: النظافة من الإيمان'),
          limit: z.number().int().min(1).max(20).default(10).describe('عدد النتائج'),
          grade: z.enum(['all', 'sahih', 'daif']).default('all').describe('all: الكل، sahih: ما حكم المحدثون بصحته أو صحة إسناده، daif: ما حكموا بضعفه أو ضعف إسناده'),
          match: z.enum(['all', 'any', 'phrase']).default('all').describe('all: كل الكلمات، any: أي كلمة، phrase: الجملة بنصها'),
          search_in: z.enum(['hadith', 'sharh']).default('hadith').describe('البحث في نص الحديث أو في شروحه'),
        },
        annotations: RO,
      },
      async ({ query, limit, grade, match, search_in }) => {
        const degree = grade === 'sahih' ? '1,2' : grade === 'daif' ? '3,4' : undefined;
        try {
          return text(formatDorar(await searchDorar(query, { limit, degree, match, inField: search_in }), query));
        } catch (e) {
          return fail(`تعذر البحث في الدرر السنية: ${e.message}`);
        }
      }
    );

    server.registerTool(
      'get_hadith_dorar',
      {
        title: 'بطاقة حديث — الدرر السنية',
        description:
          'يجلب بطاقة حديث من الدرر السنية بمعرّفه (id من نتائج check_hadith_dorar أو من رابط dorar.net/h/<id>): النص، الراوي، المحدث، المصدر، خلاصة الحكم، التخريج، ومع الصلاحية: الشرح وأصول الحديث والأحاديث المشابهة بأحكامها. ' +
          'انقل الأحكام بنصها حرفيًا مع الروابط.',
        inputSchema: { id: z.string().min(3).max(40).describe('معرّف الحديث، مثل 45wXAdej') },
        annotations: RO,
      },
      async ({ id }) => {
        try {
          return text(formatDorarCard(await getDorarHadith(id)));
        } catch (e) {
          return fail(`تعذر جلب البطاقة: ${e.message}`);
        }
      }
    );
  }

  server.registerTool(
    'list_languages',
    {
      title: 'لغات الترجمة',
      description: 'يعرض كل اللغات المتاحة لترجمة الأحاديث وشروحها (أكثر من 50 لغة) مع رموزها لاستخدامها في get_hadith.',
      inputSchema: {},
      annotations: RO,
    },
    async () => {
      try {
        const l = await core.languages();
        return text(`اللغات المتاحة (${l.length}):\n${l.map((x) => `${x.code} — ${x.native}`).join('\n')}\n\nملاحظة: ليست كل الأحاديث مترجمة لكل اللغات.`);
      } catch (e) {
        return fail(`تعذر جلب اللغات: ${e.message}`);
      }
    }
  );

  server.registerTool(
    'list_categories',
    {
      title: 'تصنيفات الأحاديث',
      description: 'يعرض تصنيفات الموسوعة (العقيدة، الفقه، الفضائل والآداب، ...). بدون parent_id يعرض التصنيفات الرئيسية.',
      inputSchema: { parent_id: z.number().int().optional().describe('رقم التصنيف الأب لعرض فروعه') },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ parent_id }) => {
      const r = core.listCategories(parent_id);
      if (!r.length) return text('لا توجد تصنيفات فرعية. استخدم list_hadiths_by_category لعرض أحاديثه.');
      const head = parent_id ? `فروع: ${core.categoryPath(parent_id)}\n` : 'التصنيفات الرئيسية:\n';
      return text(head + r.map((c) => `- [${c.id}] ${c.title} — ${c.count} حديث${c.hasChildren ? ' (له فروع)' : ''}`).join('\n'));
    }
  );

  server.registerTool(
    'list_hadiths_by_category',
    {
      title: 'أحاديث تصنيف',
      description: 'يعرض أحاديث تصنيف معيّن مع التنقل بين الصفحات.',
      inputSchema: {
        category_id: z.number().int().describe('رقم التصنيف'),
        page: z.number().int().min(1).default(1),
        per_page: z.number().int().min(1).max(50).default(20),
      },
      annotations: RO,
    },
    async ({ category_id, page, per_page }) => {
      try {
        const r = await core.listByCategory(category_id, { page, perPage: per_page });
        return text(`${core.categoryPath(category_id)} — صفحة ${r.page} من ${r.lastPage} (${r.total} حديث)\n${r.items.map((h) => `- [${h.id}] ${h.title}`).join('\n')}`);
      } catch (e) {
        return fail(`تعذر جلب التصنيف: ${e.message}`);
      }
    }
  );

  server.registerTool(
    'hadith_of_the_day',
    {
      title: 'حديث اليوم',
      description: 'يرجع حديثًا ثابتًا لكل يوم (نفس الحديث لكل المستخدمين في اليوم نفسه)، أو حديثًا عشوائيًا إذا random=true. مفيد للرسائل اليومية والتذكير.',
      inputSchema: { random: z.boolean().default(false) },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ random }) => {
      const h = random ? core.randomHadith() : core.hadithOfDay();
      try {
        return text(fmtHadith(await core.getHadith(h.id), 'ar'));
      } catch {
        return text(`${fmtList([h])}\n${h.url}`);
      }
    }
  );

  return server;
}
