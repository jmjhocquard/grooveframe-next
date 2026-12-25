<?php
/**
 * Plugin Name:       Grooveframe
 * Description:       Vinyl records and their sleeves in 3D: a block, a shortcode, and WooCommerce product pages.
 * Version:           1.0.0
 * Requires at least: 6.5
 * Requires PHP:      7.4
 * License:           MIT
 * Text Domain:       grooveframe
 * Update URI:        https://github.com/jmjhocquard/grooveframe-next
 *
 * The folder "assets" holds the files from "standalone" of the npm package @grooveframe/viewer.
 */

defined( 'ABSPATH' ) || exit;

/** Keeps what a record needs from untrusted settings and drops the rest. */
function grooveframe_scene( array $settings ): array {
	$scene = array();
	foreach ( array( 'front', 'back', 'spine', 'label' ) as $side ) {
		$url = esc_url_raw( (string) ( $settings[ $side ] ?? '' ), array( 'http', 'https' ) );
		if ( $url ) {
			$scene['artwork'][ 'label' === $side ? 'labelA' : $side ] = array( 'src' => $url );
		}
	}
	$colors = array_filter( array_map( 'sanitize_hex_color', preg_split( '/[\s,]+/', (string) ( $settings['vinyl'] ?? '' ) ) ) );
	if ( $colors ) {
		$scene['records'] = array(
			array(
				'pattern' => count( $colors ) > 1 ? 'splatter' : 'solid',
				'colors'  => array_map(
					static function ( $color ) {
						return array( 'color' => $color );
					},
					array_values( $colors )
				),
			),
		);
	}
	if ( in_array( $settings['packaging'] ?? '', array( 'sleeve', 'gatefold', 'box', 'none' ), true ) ) {
		$scene['packaging'] = array( 'type' => $settings['packaging'] );
	}
	if ( ! empty( $settings['film'] ) && 'false' !== $settings['film'] ) {
		$scene['film'] = array( 'enabled' => true );
	}
	if ( ! empty( $settings['camera'] ) ) {
		$scene['camera'] = array( 'preset' => sanitize_key( $settings['camera'] ) );
	}
	/**
	 * Changes the scene before it is written to the page.
	 *
	 * @param array $scene    Grooveframe configuration.
	 * @param array $settings Settings of the block, the shortcode or the product.
	 */
	return (array) apply_filters( 'grooveframe_scene', $scene, $settings );
}

/** The element. The picture inside shows until the record is ready, and stays if it cannot be shown. */
function grooveframe_html( array $settings, string $alt, string $fallback = '' ): string {
	wp_enqueue_script_module( 'grooveframe', plugins_url( 'assets/grooveframe.js', __FILE__ ), array(), '1.0.0' );
	if ( ! $fallback && ! empty( $settings['front'] ) ) {
		$fallback = sprintf( '<img src="%s" alt="%s" loading="lazy">', esc_url( $settings['front'] ), esc_attr( $alt ) );
	}
	return sprintf(
		'<groove-frame alt="%s" style="display:block;aspect-ratio:1"><script type="application/json">%s</script>%s</groove-frame>',
		esc_attr( $alt ),
		// JSON_HEX_TAG keeps a "</script>" in the settings from ending the element.
		wp_json_encode( (object) grooveframe_scene( $settings ), JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES ),
		wp_kses_post( $fallback )
	);
}

add_action(
	'init',
	static function () {
		register_block_type( __DIR__ . '/block' );
	}
);

add_shortcode(
	'grooveframe',
	static function ( $atts ) {
		$atts = shortcode_atts(
			array(
				'front'     => '',
				'back'      => '',
				'spine'     => '',
				'label'     => '',
				'vinyl'     => '',
				'packaging' => '',
				'film'      => '',
				'camera'    => '',
				'alt'       => '',
			),
			(array) $atts,
			'grooveframe'
		);
		return grooveframe_html( $atts, $atts['alt'] ? $atts['alt'] : get_the_title() );
	}
);

/* WooCommerce: two fields on the product, and the record in place of its first picture. */

add_action(
	'woocommerce_product_options_general_product_data',
	static function () {
		global $product_object;
		echo '<div class="options_group">';
		wp_nonce_field( 'grooveframe_product', 'grooveframe_nonce' );
		woocommerce_wp_checkbox(
			array(
				'id'          => '_grooveframe',
				'label'       => __( 'Show as a record', 'grooveframe' ),
				'description' => __( 'The product image becomes the front cover, the first gallery image the back.', 'grooveframe' ),
				'value'       => $product_object->get_meta( '_grooveframe' ),
			)
		);
		woocommerce_wp_text_input(
			array(
				'id'          => '_grooveframe_vinyl',
				'label'       => __( 'Vinyl colours', 'grooveframe' ),
				'placeholder' => '#c93a22 #efe3c8',
				'value'       => $product_object->get_meta( '_grooveframe_vinyl' ),
			)
		);
		echo '</div>';
	}
);

add_action(
	'woocommerce_admin_process_product_object',
	static function ( $product ) {
		$nonce = isset( $_POST['grooveframe_nonce'] ) ? sanitize_text_field( wp_unslash( $_POST['grooveframe_nonce'] ) ) : '';
		if ( ! wp_verify_nonce( $nonce, 'grooveframe_product' ) ) {
			return;
		}
		$product->update_meta_data( '_grooveframe', isset( $_POST['_grooveframe'] ) ? 'yes' : 'no' );
		$vinyl = isset( $_POST['_grooveframe_vinyl'] ) ? sanitize_text_field( wp_unslash( $_POST['_grooveframe_vinyl'] ) ) : '';
		$product->update_meta_data( '_grooveframe_vinyl', $vinyl );
	}
);

/** Settings of a product that is shown as a record, or null. */
function grooveframe_product_settings( $product ): ?array {
	if ( ! $product instanceof WC_Product || 'yes' !== $product->get_meta( '_grooveframe' ) || ! $product->get_image_id() ) {
		return null;
	}
	$gallery = $product->get_gallery_image_ids();
	return array(
		'front'  => wp_get_attachment_image_url( $product->get_image_id(), 'full' ),
		'back'   => $gallery ? wp_get_attachment_image_url( $gallery[0], 'full' ) : '',
		'vinyl'  => $product->get_meta( '_grooveframe_vinyl' ),
		'camera' => 'record-out',
	);
}

add_filter(
	'woocommerce_single_product_image_thumbnail_html',
	static function ( $html, $image_id ) {
		global $product;
		$settings = grooveframe_product_settings( $product );
		if ( ! $settings || (int) $image_id !== (int) $product->get_image_id() ) {
			return $html;
		}
		// The class keeps the place of the picture in the gallery of the theme.
		return '<div class="woocommerce-product-gallery__image">' . grooveframe_html( $settings, $product->get_name() ) . '</div>';
	},
	10,
	2
);
