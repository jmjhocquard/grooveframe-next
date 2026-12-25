<?php
/**
 * The block on the page.
 *
 * @var array $attributes Settings of the block.
 */

defined( 'ABSPATH' ) || exit;

printf(
	'<div %s>%s</div>',
	get_block_wrapper_attributes(), // phpcs:ignore WordPress.Security.EscapeOutput -- escaped by WordPress.
	grooveframe_html( $attributes, $attributes['alt'] ? $attributes['alt'] : get_the_title() ) // phpcs:ignore WordPress.Security.EscapeOutput -- escaped inside.
);
