<?php
/**
 * Plugin Name: Kilo Spec Bridge
 * Description: نمایش جدول مشخصات از attributes واقعی ووکامرس + متای porter_* و دکمه غنی‌سازی با Kilo. نوشتن قیمت/محصول با ایجنت product-porter است، نه این پلاگین.
 * Version: 0.1.0
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Author: product-porter
 * License: GPL-2.0-or-later
 * Text Domain: kilo-spec-bridge
 */

defined('ABSPATH') || exit;

define('KILO_SPEC_BRIDGE_VER', '0.1.0');
define('KILO_SPEC_BRIDGE_DIR', plugin_dir_path(__FILE__));

require_once KILO_SPEC_BRIDGE_DIR . 'includes/render-spec.php';
require_once KILO_SPEC_BRIDGE_DIR . 'includes/enrich.php';

add_action('wp_enqueue_scripts', function () {
    if (!is_product()) {
        return;
    }
    wp_enqueue_style(
        'kilo-spec-bridge',
        plugins_url('assets/spec.css', __FILE__),
        [],
        KILO_SPEC_BRIDGE_VER
    );
});
