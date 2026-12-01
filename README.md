# موصّل الأحاديث النبوية — hadeeth-mcp

موصّل MCP يربط **Claude** (وأي مساعد يدعم MCP) بـ **موسوعة الأحاديث النبوية** [HadeethEnc.com](https://hadeethenc.com).
تحصل منه على أحاديث صحيحة وحسنة، مع شرح مبسط وفوائد ومعاني كلمات، وترجمات لأكثر من 50 لغة.

> اسأل Claude: «وش الحديث اللي فيه تبسمك في وجه أخيك؟ واشرحه لي». يبحث في الموسوعة ويجيب النص والشرح كما هو، مع المصدر.

## ليش هذا الموصّل؟

- **عربي أولًا:** البحث يتسامح مع التشكيل والهمزات (أ/ا/إ) والتاء المربوطة والألف المقصورة والأخطاء الإملائية البسيطة. يشتغل على مكتبة [arabic-match](https://github.com/adawat-ar/arabic-match).
- **عربي وإنجليزي:** كل نتيجة تطلع بعنوانها العربي والإنجليزي، وتقدر تبحث بالإنجليزي، ومعه عناوين بالفرنسي والأردو والإندونيسي والتركي والبنغالي والروسي والإسباني.
- **يبحث في النص الكامل:** مو بس في العنوان. تقدر تبحث بجملة من وسط الحديث.
- **ما يخترع:** إذا القول مو موجود في الموسوعة، مثل «الجنة تحت أقدام الأمهات» أو «النظافة من الإيمان»، يقول ذلك صراحة.
- **أمانة النقل:** ينقل النص والشرح كما هما دون تعديل، ويذكر المصدر ورابط الحديث دائمًا.

## الأدوات

| الأداة | الوظيفة |
|---|---|
| `search_hadith` | بحث بكلمة أو جملة أو موضوع، بالعربي أو الإنجليزي. يرجع رقم الحديث وعنوانه بالعربي والإنجليزي ودرجته وتخريجه |
| `get_hadith` | الحديث كامل: النص، التخريج، الدرجة، الشرح، الفوائد، معاني الكلمات، المراجع. يدعم 50+ لغة |
| `list_languages` | كل لغات الترجمة المتاحة (72 لغة) ورموزها |
| `list_categories` | تصنيفات الموسوعة: العقيدة، الفقه، الفضائل والآداب… |
| `list_hadiths_by_category` | أحاديث تصنيف معيّن، مع الصفحات |
| `hadith_of_the_day` | حديث اليوم (نفسه لكل الناس في نفس اليوم) أو حديث عشوائي |

## التشغيل

```bash
npm install
npm start            # سيرفر HTTP على :3000/mcp  (للربط كموصّل مخصص في Claude)
npm run stdio        # وضع stdio (لـ Claude Desktop / Claude Code)
npm test
npm run update-data  # تحديث الفهرس من الموسوعة (~دقيقتين)
```

### Claude Desktop (محلي)

```json
{
  "mcpServers": {
    "hadeeth": { "command": "node", "args": ["/path/to/hadeeth-mcp/bin/stdio.js"] }
  }
}
```

### موصّل مخصص في claude.ai

ارفع السيرفر على أي استضافة Node (فيه ملف `render.yaml` جاهز لـ Render). بعدها أضف الرابط `https://<your-host>/mcp` من إعدادات Claude ← الموصّلات ← إضافة موصّل مخصص.

## البيانات

- الفهرس في `data/`: 3574 حديثًا بالعربية مع نصوصها وتخريجها ودرجتها، و493 تصنيفًا، ونصوص 2328 حديثًا بالإنجليزية، وعناوين مترجمة لـ8 لغات.
- الشرح والترجمات تُجلب مباشرة من واجهة الموسوعة.

## الحقوق

- الكود: رخصة MIT.
- المحتوى: ملك موسوعة الأحاديث النبوية [HadeethEnc.com](https://hadeethenc.com)، ويُستخدم وفق شروطها:
  - عدم التعديل أو الزيادة أو الحذف.
  - ذكر المصدر بوضوح.
  - تبقى الأحاديث وترجماتها مجانية.
- هذا المشروع مستقل، وغير تابع للموسوعة رسميًا.

> ⚠️ الموصّل أداة للوصول إلى الأحاديث وشروحها، **وليس مصدر فتوى**. للمسائل الشرعية ارجع لأهل العلم.

---

## English

MCP server for the [HadeethEnc.com](https://hadeethenc.com) encyclopedia of authentic hadiths.
- **Search:** Arabic-aware fuzzy full-text search, tolerant of diacritics, hamza, ta marbuta and typos.
- **Hadith details:** full text, grade, explanation, benefits and word meanings, in 50+ languages.
- **Content:** reproduced verbatim, with attribution.

Bilingual results (Arabic + English titles); search in Arabic, English and 7 other languages.

Tools: `search_hadith`, `get_hadith`, `list_languages`, `list_categories`, `list_hadiths_by_category`, `hadith_of_the_day`.
Run it with `npm start` (Streamable HTTP at `/mcp`) or `npm run stdio`.
