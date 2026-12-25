# Integration examples

Every example is a complete project. Copy its folder, install, run. The sample covers come from `@grooveframe/presets`; copy its
`artwork` folder to the public folder of the example (`artwork/` for the plain page).

The packages are on npm. To add them to a project of your own, for example for `react`:

```sh
npm install @grooveframe/viewer @grooveframe/react
```

| Folder | Shows | Page |
|---|---|---|
| `html` | A page without a build step: attributes, and a configuration inside the element | `index.html` |
| `typescript` | Product showcase with pressings, movements, picture and film export | `index.html` |
| | Record collection: many records, one graphics context | `collection.html` |
| | Album page: the record follows the text | `album.html` |
| | Releases from a headless CMS | `headless.html` |
| `react` | The component of `@grooveframe/react` | |
| `vue` | The element with a reactive configuration | |
| `svelte` | The element in Svelte 5 | |
| `astro` | A static portfolio; covers show without JavaScript | |
| `wordpress` | Plugin with a block, the shortcode `[grooveframe]` and WooCommerce product pages | |
| `shopify` | Theme section for product pages | |

## WordPress and WooCommerce

1. Copy `wordpress/grooveframe` to `wp-content/plugins`.
2. Copy the files of `standalone` from `@grooveframe/viewer` to `wp-content/plugins/grooveframe/assets`.
3. Activate the plugin. Add the block "Vinyl record", or write `[grooveframe front="https://…/cover.jpg" vinyl="#c93a22"]`.

In WooCommerce, tick "Show as a record" in the general data of a product. Its image becomes the front cover, the first gallery
image the back. This replaces the picture in themes that use the classic product gallery. In a block theme, put the block in the
product template instead. The filter `grooveframe_scene` changes a scene in PHP before it is written.

## Shopify

1. Copy the files of `standalone` from `@grooveframe/viewer` to the `assets` folder of the theme, and
   `shopify/sections/grooveframe-record.liquid` to `sections`.
2. Add the section "Vinyl record" to the product template in the theme editor.
3. Optional: define the metafields listed at the top of the section, to give each product its own vinyl and back cover.

## What has to be right on any site

- **Images from another address** need the header `Access-Control-Allow-Origin`. Without it a browser does not let WebGL use them, and
  the record shows a plain cover with a note in the event `grooveframe:notes`.
- **A content security policy** must allow the script (`script-src`), the addresses of images and configurations (`connect-src`, because
  they are fetched), and `blob:` in `img-src` for SVG covers.
- **Height:** the element needs one. `aspect-ratio: 1` with `display: block` does it.
- **An image inside the element** shows first, and stays if the record cannot be shown.

## How they are tested

`pnpm test:consumer` packs the packages, installs them in copies of these projects outside the repository, builds each, opens every
page and waits for every record. That covers `html`, `typescript`, `react`, `vue`, `svelte` and `astro`.

The WordPress plugin was tried by hand in WordPress Playground with WooCommerce and the theme Storefront. The Shopify section
passes Shopify's own theme check (`theme-check:recommended`) and was rendered with LiquidJS and sample products, not in a shop.
