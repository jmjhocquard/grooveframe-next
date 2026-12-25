## WordPress and WooCommerce

For WordPress 6.5 or newer. The plugin in [examples/wordpress]({repository}/tree/v{version}/examples/wordpress) adds a block, a shortcode and records on product pages.

1. Copy the folder `grooveframe` to `wp-content/plugins`.
2. Copy the files of `standalone` from `@grooveframe/viewer` to its folder `assets`. They are also attached to every release.
3. Activate the plugin and add the block "Vinyl record", or write a shortcode:

```html
[grooveframe front="https://example.com/cover.jpg" vinyl="#c93a22" camera="record-out"]
```

In WooCommerce, tick "Show as a record" in the general data of a product. Its image becomes the front cover and the first picture of the gallery the back. This replaces the picture in themes with the classic product gallery; in a block theme, put the block into the product template.

The shortcode takes these settings, and the block most of them:

| Name | Values |
|---|---|
| `front`, `back`, `spine`, `label` | Addresses of images |
| `vinyl` | One to four colours, separated by spaces |
| `packaging` | `sleeve`, `gatefold`, `box` or `none` |
| `film` | `true` for shrink-wrap |
| `camera` | A [view](scene.html) |
| `alt` | Text for people who do not see the picture |

Everything else, such as light, background, size and animation, goes through the filter `grooveframe_scene`, which gets the [configuration](configuration.html) before it is written:

```php
add_filter( 'grooveframe_scene', function ( array $scene, array $settings ) {
	$scene['lighting']  = array( 'preset' => 'window' );
	$scene['animation'] = array(
		'duration' => 12,
		'clips'    => array( array( 'target' => 'yaw', 'duration' => 12, 'from' => 0, 'to' => 360, 'ease' => 'linear' ) ),
	);
	return $scene;
}, 10, 2 );
```

`$settings` holds what the shortcode, the block or the product was given.

The plugin was tried by hand in WordPress Playground, with WooCommerce and the theme Storefront.

## Shopify

1. Copy the files of `standalone` to the `assets` of the theme and [the section]({repository}/tree/v{version}/examples/shopify) to `sections`.
2. Add the section "Vinyl record" to the product template in the theme editor.
3. To give a product its own vinyl and back cover, define the metafields named at the top of the section.

The section was rendered with sample products and LiquidJS. It has not been tried in a running shop yet, so test it in a copy of your theme first.

## Headless systems

Sanity, Contentful, Strapi, Directus, Payload: all answer with JSON. One function turns a release into a configuration, and only that function knows your content:

```ts
import { mount } from '@grooveframe/viewer';

type Release = { title: string; cover: { url: string }; colors: string[]; sealed: boolean };

const toRecord = ({ cover, colors, sealed }: Release) => ({
  artwork: { front: { src: cover.url } },
  records: [{ colors: colors.map((color) => ({ color })) }],
  film: { enabled: sealed },
});

const releases: Release[] = await (await fetch('/api/releases')).json();
for (const release of releases)
  mount(shelf, toRecord(release), { alt: release.title, poster: release.cover.url });
```

A page may hold many records. They share one graphics context and are drawn only near the screen.
