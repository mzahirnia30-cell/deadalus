product-porter — انتقال محصول از سایت مبدأ به ووکامرس
================================================================

یک **ایجنت** مستقل (نه پلاگین، نه فقط چت‌باکس) که:

1. **کشف** می‌کند: sitemap / لیستینگ → فهرست URL محصولات
2. **استخراج** می‌کند با ۴ لایه: JSON-LD → JSON تعبیه‌شده (مثل `__NEXT_DATA__`) →
   selectorهای **یادگیرنده** → fallback با LLM (اختیاری)
3. **نرمال** می‌کند: قیمت (رقم فارسی/جداکننده)، ارز (تومان/ریال/$/€)، متن HTML،
   دسته‌بندی، موجودی + **دانلود عکس با dedupe به‌ощت SHA1**
4. **پیش‌نمایش (dry-run)**: دیف محلی بدون هیچ تماس API
5. **وارد می‌کند** به ووکامرس: batch، idempotent با SKU قطعی (`porter-<site>-…`)
   و `porter_source_url` در meta
6. **همگام می‌کند**: sync روزانه‌ی قیمت/موجودی (cron خور)

خروجی: **ایجنت (هسته) + چت‌باکس (رابط)** — پلاگین مرورگر منتفی است
(به‌روزرسانی دستی چند محصول را می‌کند، نه اجرای زمان‌بندی‌شده و اسکیل را).

---

## شروع سریع

```bash
# 1) پیکربندی
python -m porter init                 # config.json الگو می‌سازد (این‌جا از قبل هست)
#    config.json → سایت مبدأ (base_url, discovery.include) و مقصد را ویرایش کن
#    کلیدهای ووکامرس: .env یا متغیرهای محیطی WC_URL / WC_KEY / WC_SECRET

# 2) برنامه
python -m porter plan <site>

# 3) کشف + استخراج
python -m porter discover <site>
python -m porter extract <site>

# 4) پیش‌نمایش و سپس وارد کردن واقعی
python -m porter dry-run <site>
python -m porter import <site> --apply

# 5) به‌روزرسانی قیمت‌ها (قابل cron)
python -m porter sync-prices <site> --apply

# 6) چت‌باکس وب (فارسی/RTL)
python -m porter chat --port 8787
```

مثال چت: `کاوش example 100` · `استخراج example` · `پیش‌نمایش example` ·
`وارد کن example` · `وضعیت` · `گزارش`

## selector یادگیرنده

اگر سایتی ساختار مشخصی دارد (بدون JSON-LD):

```bash
python -m porter profile set <site> title  "h1.product-title"
python -m porter profile set <site> price  ".price-now"
python -m porter profile set <site> images "div.gallery img" --attr src
```

هر اجرا hit/miss هر selector را ثبت و confidence را با EWMA به‌روز می‌کند؛
selectorهای بی‌اعتماد بعد از ۴ نمونه با `unreliable` گزارش می‌شوند.

## خروجی‌ها

- `reports/<ts>_<kind>_<site>/report.json` + `report.csv`
- `data/porter.db` (SQLite): کاتالوگ، صف، ایرادهای هر فیلد، لاگ اجراها
- `profiles/<site>.json`: selectorها + confidence

## معماری

```
product-porter/
├── config.json          ← سایت‌های مبدأ + مقصد ووکامرس
├── .env.example         ← الگوی کلیدها (WC_*, PORTER_LLM_*)
├── porter/
│   ├── css.py           ← مترجم CSS→XPath (بدون cssselect)
│   ├── httpclient.py    ← fetch با rate-limit/retry + robots.txt
│   ├── discovery.py     ← sitemap (index هم) / لیستینگ با صفحه‌بندی / لیست ثابت
│   ├── extract.py       ← ۴ لایه‌ی استخراج + ادغام اولویت‌دار
│   ├── normalize.py     ← قیمت/ارز/متن/دسته/موجودی
│   ├── images.py        ← دانلود + dedupe با SHA1
│   ├── profiles.py      ← یادگیری selector (confidence EWMA)
│   ├── store.py         ← SQLite
│   ├── wcimport.py      ← کلاینت WC REST + mapping + batch + دیف
│   ├── agent.py         ← حلقه‌ی plan→discover→extract→dry-run→apply→sync
│   ├── web.py           ← چت‌باکس وب (stdlib، RTL)
│   └── cli.py           ← python -m porter …
├── tests/               ← ۸۹ تست (fixtures: فروشگاه نمونه + WC جعلی)
└── scripts/demo.py      ← e2e آفلاین روی HTTP واقعی localhost
```

## تست و دمو

```bash
python -m pytest tests/ -q     # 89 تست
python scripts/demo.py         # کل پایپلاین بدون شبکه/فروشگاه واقعی
```

دمو: سایت نمونه + ووکامرس جعلی را روی localhost بالا می‌آورد، ۳ محصول را
کشف/استخراج/وارد می‌کند، اجرای دوم را بدون duplicate نشان می‌دهد، قیمت را
در منبع عوض می‌کند و sync را اعمال می‌کند.

---

## دیتاست‌های مرتبط (یافته‌شده برای این کار)

| دیتاست | چه دارد | کاربرد |
|---|---|---|
| **Octaprice Ecommerce Product Dataset** (GitHub، هفتگی) | قیمت/عکس/دسته/فروشنده از سایت‌های مختلف | reference نرمال‌سازی فیلد |
| **maadaa E-commerce Product Dataset** | ۲۰۰K+ SKU، ۲M+ عکس، ۱۶ دسته | طبقه‌بندی/تطبیق عکس |
| **Kaggle: E-commerce Products Image Dataset** | عکس محصول + برچسب | آموزش مدل دسته |
| **HF: gtsaidata/E-commerce-Product-Image-Classification** | عکس + کلاس | دسته‌بندی بصری |
| **Shopping Queries Dataset (ES-CI)** | جستار→محصول | نگاشت عنوان→دسته |
| **Amazon Reviews 2023 / OTTO** | تعامل کاربران | شخصی‌سازی (فاز بعد) |
| فهرست ۲۰ دیتاست e-commerce (forage.ai) | جدول ۷ use-case | مرجع انتخاب |
| **دیتاست داخلی خودتان** | خروجی extractor از سایت‌های مبدأ + بازبینی | طلایی‌ترین داده برای آموزش selector/LLM |

کاربرد در این پروژه: ساخت canonical schema، ارزیابی dedupe، و در آینده
fine-tune محلی Qwen با QLoRA (زیرساخت `training/` در همین ریپو هست).

## MCPهای مرتبط (یافته‌شده)

**سمت مبدأ (خواندن):**
- `firecrawl-mcp` — scrape، نقشه sitemap، crawl دامنه، structured extraction
- `crawl4ai` — open-source/local، رایگان، مناسب چند هزار صفحه
- `@playwright/mcp` — صفحات JS-heavy و anti-bot سبک
- `apify` — fallback برای سایت‌های سرسخت (actor آماده)
- `schema-org-mcp` — اعتبارسنجی JSON-LD خروجی

**سمت مقصد (نوشتن):**
- **WooCommerce MCP** (پیش‌نمایش رسمی WooCommerce) — product CRUD
- خود WC REST: `/wp-json/wc/v3/products` + `products/batch` (مسیر production همین است)

نمونه ثبت در `opencode.json` (کلید لازم است؛ فایل‌های ریشه این ریپو برایم
مسدود بودند و دست نزدم — خودت اضافه‌شان کن):

```json
{
  "mcp": {
    "firecrawl": {
      "type": "local",
      "command": ["npx", "-y", "firecrawl-mcp"],
      "environment": { "FIRECRAWL_API_KEY": "fc-..." }
    },
    "playwright": {
      "type": "local",
      "command": ["npx", "-y", "@playwright/mcp@latest"]
    },
    "crawl4ai": {
      "type": "local",
      "command": ["uvx", "crawl4ai-mcp"]
    }
  }
}
```

یا در `.env.mcp`: `FIRECRAWL_API_KEY=fc-…` ، `APIFY_TOKEN=…`.
نکته: داخل پایپلاین production از REST مستقیم استفاده می‌شود؛ MCP برای کاوش
دستی و اجرای از کلاینت‌های مختلف.

## نقشه‌ی اسکیل

- **الان (تا چند هزار):** SQLite + asyncio-free sequential با rate-limit،
  retry/backoff، robots.txt، hash-dedupe عکس — بدون وابستگی سنگین.
- **۱۰۰K+:** Postgres + worker چندتایی + proxy pool (فقط عندالزوم) + CDN عکس
  + جدول سری‌زمانی قیمت + cron خور روزانه `sync-prices --apply`.
- **حقوقی:** رعایت robots.txt و ToS سایت مبدأ؛ استفاده تجاری از داده/عکس
  سایت دیگر ممکن است محدودیت داشته باشد — per-site بررسی کنید.

---

## price-sync — قیمت بازار را با سایت خودت هم‌تراز کن

```bash
python -m porter price-sync                        # dry-run: فقط گزارش JSON/CSV
python -m porter price-sync --policy median --limit 50
python -m porter price-sync --apply                # فقط regular_price را عوض می‌کند
```

- **منابع**: هر سایتی که در `config.json` تعریف شود — `discovery.mode = "wc_store"`
  (فروشگاه‌های ووکامرس از Store API عمومی: بدون کلید و بدون اسکرپینگ) یا `"technolife"`
  (صفحات محصول technolife.com از JSON-LD)؛ با `--source NAME` می‌توان فقط یک منبع را خواند
- **تطبیق**: مدل نرمال‌شده (`ECAM310.80.SB` → `ECAM310.80`, `EC 685` → `EC685`)؛
  تطبیق فازی تیتر فقط `review` است و **هرگز خودکار اعمال نمی‌شود**
- **سیاست**: `median` (پیش‌فرض)، `match_min`، `match_max`، `undercut`
- **گاردها**: `min_change_percent` (۰.۵٪)، `max_change_percent` (۳۰٪)، `round_to` (۱۰۰۰ تومان)
- **تاریخچه**: mirror کاتالوگ در `dest_products`، هر تغییر در `price_changes`؛
  فقط `regular_price` نوشته می‌شود، پیش‌فرض dry-run است

### نتیجه‌ی اولین dry-run واقعی (۲۷ سپتامبر ۲۰۲۶)
- مقصد: **۳۲۱ محصول** | منبع `delonghi-ir.com`: **۲۳۰ محصول** → ۱۸ مدل بازار
- **۲۰ تطبیق** (۱۴ مدل + ۶ فازی): **۲ تغییر مجاز**، **۱۲ بلاک‌شده** (>۳۰٪)، **۶ بازبینی**
- تغییرات مجاز: `ECAM630.55` ۲۷۰M → ۳۴۵M (+۲۷.۸٪) و `ECAM290.81` ۱۰۱M → ۱۲۰M (+۱۸.۸٪)
- بلاک‌شده‌ها نیاز به +۵۶٪ تا +۷۱٪ داشتند؛ برای اعمالشان `max_change_percent` را آگاهانه بالا ببر
- قیمت‌های سایت با spot-check دوباره خوانده شد: **هیچ نوشتنی انجام نشده بود**

### فاز ۳ — منبع دوم و سوم (technolife + delonghiiran)، و probe روی emalls

**۱) emalls.ir بدون headless خوانا نیست → کنار گذاشته شد.**
صفحه‌ی محصولش (`/مشخصات_...~id~855`) با HTTP 200 و حجم ۲۲۰KB برمی‌گردد، اما **صفر** داده‌ی قیمت دارد:
`application/ld+json` = ۰، `__NEXT_DATA__` = ۰، `__INITIAL_STATE__` = ۰، رشته‌ی `"price"` = ۰؛
صفحه‌ی دسته‌بندی دلونگی هم هیچ قیمت تومانی ندارد. یعنی قیمت‌ها با JS رندر می‌شوند و برای خواندنشان
مرورگر headless لازم است (هزینه‌ی چند برابر، خارج از محدوده‌ی این فاز).

**۲) به‌جایش `delonghiiran.ir` اضافه شد** — ووکامرس با Store API عمومی (`wc_store`)،
**۲۳۱ محصول / ۱۶۴ مدل** و ۹ مدل مشترک با کاتالوگ مقصد (همه به تومان).

**۳) `technolife.com` به‌عنوان آداپتر جدید `mode: "technolife"`** (`porter/technolife.py`):
- `robots.txt` فقط خزنده‌های AI نام‌دار (ClaudeBot, CCBot, ...) و مسیرهای حساب/سبد را بلاک می‌کند؛
  کلاینت عمومی مجاز است و در هر حال هر URL از `RobotsCache` رد می‌شود
- کشف: لیست برند `discovery.listing_urls` (مثلاً `/brand/delonghi` — همان ۳۱ محصول کل برند،
  بدون صفحه‌بندی) → هر صفحه‌ی `/product-<id>/<slug>`
- پارس: JSON-LD `@type: Product`؛ از `AggregateOffer` **ارزان‌ترین** قیمت انتخاب می‌شود
  (cheapest nested offer سپس `lowPrice`؛ هرگز `highPrice` که قیمت مصرف‌کننده‌ی معمولی است)
- قیمت‌های technolife به **ریال** است؛ `price_divisor: 10` در config آن‌ها را تومان می‌کند
- صفحاتی که قیمت ندارند (`offers: null` / بدون JSON-LD) در meta با `no_price` / `no_data` شمرده می‌شوند

### نتیجه‌ی dry-run سه‌منبعی (۲۷ سپتامبر ۲۰۲۶، بدون هیچ نوشتنی)

| معیار | فاز ۱ (یک منبع) | حالا (سه منبع) |
|---|---|---|
| محصولات منبع | ۲۳۰ | **۴۷۶** (delonghi-ir ۲۳۰ + technolife ۱۵ + delonghiiran ۲۳۱) |
| مدل‌های بازار | ۱۸ | **۱۷۲** |
| تطبیق‌شده | ۲۰ | **۵۳** |
| با ≥۲ منبع (`multi_source`) | ۰ | **۱۴** |
| مجاز (`change`) | ۲ | **۳** |
| بلاک‌شده (گارد ۳۰٪) | ۱۲ | **۴۳** |
| بازبینی فازی (`review`) | ۶ | ۷ |

- تغییرات مجاز: `ECAM630.55` ۲۷۰M → ۳۴۵M (+۲۷.۸٪)، `ECAM610.75` ۲۱۵M → ۲۷۷.۵M (+۲۹.۱٪)،
  `EPAM960.75` ۴۴۰M → ۳۹۸M (−۹.۵٪)
- از ۳۱ صفحه‌ی technolife، ۱۵ صفحه قیمت داشتند و ۱۶ صفحه `offers: null` بودند (ناموجود) — داده‌ی بازار
  عملاً وجود ندارد، نه باگ پارس؛ همان‌ها در meta با `no_price` گزارش می‌شوند
- بلاک‌شده‌ها همان شکاف همیشگی‌اند: سایت ما زیر قیمت بازار است و گارد ۳۰٪ جلوی پرش یک‌شبه را می‌گیرد
- تطبیق فازی همچنان فقط `review` است و در `--apply` هیچ‌گاه اعمال نمی‌شود
- `python -m pytest tests/ -q` → **۱۲۰ تست سبز** (شامل `tests/test_technolife.py` با fixture محلی، بدون شبکه)
- قیمت سه محصولی که در گزارش «مجاز» بودند دوباره از Store API خوانده شد: **بدون تغییر** (dry-run خالص)
