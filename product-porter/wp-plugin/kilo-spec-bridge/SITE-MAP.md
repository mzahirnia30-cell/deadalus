# SITE-MAP — ساختار واقعی مقصد و منابع (فاز A، خواندنی واقعی سپتامبر ۲۰۲۶)

## مقصد: kitchens-update.ir (ووکامرس، Woodmart-ish)

خوانده‌شده با REST (کلید واقعی، فقط GET) روی ۳ محصول + Store API عمومی.

- `type`: همیشه `simple` — بدون variation در نمونه‌ها
- `status`: `publish` | `sku`: **خالی** | `tags`: `[]` همیشه
- `attributes` / `default_attributes`: **`[]` همیشه** — هیچ attribute واقعی ووکامرس وجود ندارد
- `dimensions/weight`: خالی
- `stock`: `manage_stock=false`, `stock_quantity=null`, `stock_status=instock|outofstock`
- `categories`: واقعی و سلسله‌مراتبی (مثل `سشوار` id=70 + `مراقبت از مو` id=67)؛ ~۴۰ دسته
- **`short_description` = بلوک spec مقصد** — قالب ثابت:
  `<div class="product-fields-item"><div class="product-fields-item-name">نام ویژگی</div>`
  `<div class="product-fields-item-value">مقدار</div></div>` (تکرار به‌ازای هر ویژگی)
- `description` = پاراگراف معرفی فارسی (`<p>...`)
- `images`: ۸–۱۱ عکس در مدیا‌لایبرری خود سایت
- `meta_data`: فقط `rank_math_internal_links_processed` — هیچ `porter_*` روی محصولات قدیمی نیست

## منبع ۱/۳: delonghi-ir.com (ووکامرس + Woodmart)

- Store API عمومی: `name/slug/permalink/sku/prices(images=[],categories=[])` — **images/categories خالی‌اند!**
- صفحه HTML محصول (Woodmart): `h1.product_title`, `p.price bdi`, `p.stock.out-of-stock`,
  `div.product_meta > span.posted_in` (تک‌دسته، اینجا «بدون دسته‌بندی»)
- **بدون تب توضیح/مشخصات**: `product-tabs-wrapper` فقط `div#reviews` دارد؛ `description/short_description`
  در Store API خالی (`""`)؛ جدول spec وجود ندارد (tables=0)
- نتیجه: از این منبع فقط **title + price + availability + model** قابل اتکاست؛ عکس/توضیح/spec ندارد

## منبع ۲/۳: delonghiiran.ir (ووکامرس، Store API)

- مثل delonghi-ir خوانده می‌شود (`mode: wc_store`)؛ ۲۳۱ محصول / ۱۶۴ مدل
- جزئیات تکی صفحه هنوز پروب نشده — در فاز B با همان fullspec extractor خوانده می‌شود

## منبع ۳/۳: technolife.com (غیر ووکامرس، JSON-LD)

- لیست `/brand/delonghi` (۳۱ محصول) → صفحات `/product-<id>/` با `@type: Product` + `AggregateOffer`
- قیمت ریالی ÷ ۱۰ → تومان؛ ۱۵ قیمت‌دار + ۱۶ `offers:null` (ناموجود)
- spec ساخت‌یافته ندارد؛ توضیح صفحه در فاز B بررسی می‌شود

## نگاشت full-spec (مقصد ← منبع)

| فیلد مقصد | منبع |
|---|---|
| `name` | `title` (تمیز‌شده) |
| `regular_price/sale_price` | قیمت تومان + حراج (low/high) |
| `short_description` | **جدول spec مقصد** (`product-fields-item`) — از attributes ساخته می‌شود |
| `description` | معرفی + جدول ویژگی‌ها (fallback فعلی حفظ می‌شود) |
| `attributes` (واقعی WC) | **جدید فاز C**: ساخت attribute + term + اتصال به محصول |
| `categories` | سلسله‌مراتب مقصد؛ دسته منبع فقط پیشنهاد (نه ساخت خودکار) |
| `tags` | تگ مدل (`ECAM310.80`) — جدید فاز C |
| `images` | گالری کامل منبع (dedupe SHA1 موجود) |
| `stock_status` | `outofstock` فقط وقتی منبع صریح ناموجود است |
| `meta_data porter_*` | `porter_source_url/site/content_hash/currency/rating/review/attr_*` (موجود) |
