=== Kilo Spec Bridge ===
Contributors: product-porter
Tags: woocommerce, specs, kilo
Requires at least: 6.0
Requires PHP: 8.0
Stable tag: 0.1.0
License: GPLv2 or later

نمایش جدول مشخصات از attributes واقعی ووکامرس (با fallback متای porter_*) و دکمه غنی‌سازی با Kilo.

== Description ==

- شورت‌کد `[kilo_spec]` + نمایش خودکار بعد از توضیح کوتاه در صفحه تکی محصول.
- ترتیب منبع: attributes واقعی ووکامرس، بعد `porter_spec`، بعد `porter_attr_*`.
- متاباکس «غنی‌سازی Kilo» فقط درخواست را در صف (`_kilo_enrich_state=queued`) ثبت می‌کند؛ اجرا با ایجنت `python -m porter enrich` است. این پلاگین قیمت نمی‌نویسد.

== Installation ==

1. پوشه `kilo-spec-bridge` را در `wp-content/plugins/` کپی کنید.
2. از پیشخوان فعال کنید. بدون تنظیمات اضافه کار می‌کند.
