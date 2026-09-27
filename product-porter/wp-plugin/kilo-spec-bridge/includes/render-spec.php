<?php
/**
 * Spec rendering: real WooCommerce attributes first, porter_* meta fallback.
 * Usage: [kilo_spec] — or auto-appended after the short description on singles.
 */

defined('ABSPATH') || exit;

/**
 * Ordered spec rows for a product: attributes > porter_spec JSON > porter_attr_*.
 *
 * @return array<int, array{name: string, value: string}>
 */
function kilo_spec_rows($product_id) {
    $rows = [];
    $product = function_exists('wc_get_product') ? wc_get_product($product_id) : null;

    if ($product) {
        foreach ($product->get_attributes() as $attr) {
            if (is_a($attr, 'WC_Product_Attribute')) {
                $name = $attr->get_name();
                $value = implode('، ', $attr->get_options());
            } elseif (is_array($attr) && !empty($attr['name'])) {
                $name = (string) $attr['name'];
                $opts = $attr['options'] ?? $attr['value'] ?? [];
                $value = is_array($opts) ? implode('، ', $opts) : (string) $opts;
            } else {
                continue;
            }
            $name = trim(wp_strip_all_tags((string) $name));
            $value = trim(wp_strip_all_tags((string) $value));
            if ($name !== '' && $value !== '') {
                $rows[] = ['name' => $name, 'value' => $value];
            }
        }
    }
    if ($rows) {
        return $rows;
    }

    $json = get_post_meta($product_id, 'porter_spec', true);
    if (is_string($json) && $json !== '') {
        $decoded = json_decode($json, true);
        if (is_array($decoded)) {
            foreach ($decoded as $r) {
                if (is_array($r) && !empty($r['name']) && isset($r['value'])) {
                    $rows[] = ['name' => (string) $r['name'], 'value' => (string) $r['value']];
                }
            }
        }
    }
    if ($rows) {
        return $rows;
    }

    global $wpdb;
    $like = $wpdb->esc_like('porter_attr_') . '%';
    // phpcs:ignore WordPress.DB.DirectDatabaseQuery
    $metas = $wpdb->get_results($wpdb->prepare(
        "SELECT meta_key, meta_value FROM {$wpdb->postmeta} WHERE post_id = %d AND meta_key LIKE %s",
        $product_id, $like
    ), ARRAY_A);
    foreach ((array) $metas as $m) {
        $label = preg_replace('/^porter_attr_/', '', (string) $m['meta_key']);
        $label = trim(str_replace('_', ' ', $label));
        $value = trim((string) $m['meta_value']);
        if ($label !== '' && $value !== '') {
            $rows[] = ['name' => $label, 'value' => $value];
        }
    }
    return $rows;
}

function kilo_spec_table_html($product_id) {
    $rows = kilo_spec_rows((int) $product_id);
    if (!$rows) {
        return '';
    }
    $out = '<div class="kilo-spec-table" role="table" aria-label="مشخصات فنی">';
    foreach ($rows as $r) {
        $out .= '<div class="kilo-spec-row" role="row">'
            . '<div class="kilo-spec-name" role="cell">' . esc_html($r['name']) . '</div>'
            . '<div class="kilo-spec-value" role="cell">' . esc_html($r['value']) . '</div>'
            . '</div>';
    }
    return $out . '</div>';
}

add_shortcode('kilo_spec', function ($atts) {
    $atts = shortcode_atts(['id' => get_the_ID()], $atts, 'kilo_spec');
    return kilo_spec_table_html((int) $atts['id']);
});

// Show once after the short description on single products (theme already
// renders short_description as its own product-fields-item spec list).
add_action('woocommerce_single_product_summary', function () {
    if (!is_product()) {
        return;
    }
    echo kilo_spec_table_html(get_the_ID()); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
}, 25);
