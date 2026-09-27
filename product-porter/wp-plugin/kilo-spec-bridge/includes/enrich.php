<?php
/**
 * Enrich button: queue a product for Kilo enrichment by the porter agent.
 *
 * The plugin NEVER calls the gateway or writes prices itself. It only records
 * an enrichment request (draft note + meta flag) that the agent picks up:
 *   python -m porter enrich --product <id>
 */

defined('ABSPATH') || exit;

add_action('add_meta_boxes', function () {
    add_meta_box(
        'kilo_spec_enrich',
        'غنی‌سازی Kilo',
        'kilo_spec_enrich_box',
        'product',
        'side',
        'default'
    );
});

function kilo_spec_enrich_box($post) {
    $state = get_post_meta($post->ID, '_kilo_enrich_state', true);
    $state = $state !== '' ? $state : 'none';
    wp_nonce_field('kilo_spec_enrich', 'kilo_spec_enrich_nonce');
    echo '<p>وضعیت: <strong>' . esc_html($state) . '</strong></p>';
    echo '<p><label><input type="checkbox" name="kilo_spec_enrich_request" value="1"> '
        . 'درخواست غنی‌سازی مشخصات با Kilo</label></p>';
    echo '<p class="description">اجرا با ایجنت انجام می‌شود، نه داخل وردپرس.</p>';
}

add_action('save_post_product', function ($post_id) {
    if (!isset($_POST['kilo_spec_enrich_nonce'])
        || !wp_verify_nonce(sanitize_key($_POST['kilo_spec_enrich_nonce']), 'kilo_spec_enrich')) {
        return;
    }
    if (!current_user_can('edit_post', $post_id)) {
        return;
    }
    if (!empty($_POST['kilo_spec_enrich_request'])) {
        update_post_meta($post_id, '_kilo_enrich_state', 'queued');
        update_post_meta($post_id, '_kilo_enrich_queued_at', current_time('mysql'));
    }
});
