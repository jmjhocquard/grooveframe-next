## Version {version}

The first release of a complete rewrite. All changes are in [CHANGELOG.md]({repository}/blob/v{version}/CHANGELOG.md).

## What stays the same

The packages follow semantic versioning. Within version 1:

- A configuration written today keeps working. New settings may be added; none is removed or renamed.
- The names and types on the page [JavaScript](javascript.html) stay, and so do the attributes, properties, methods, events and styles of [the element](element.html).
- The query and the messages of [`embed.html`](iframe.html) stay.
- The shortcode, the block and the filter of the WordPress plugin and the metafields of the Shopify section stay.
- `grooveframe.js`, `embed.html` and `schema.json` stay at `{site}v1/`, always from the newest release. The files of each release also stay in a folder of their own, such as `{site}v{version}/`.

What may change is the picture: materials get better, so a record can look a little different after an update. If a picture has to stay exactly as it is, export it, use the folder of one release, or host its files yourself.

Modules under `/internal` are not covered.

## Licence

Grooveframe is free under the [MIT licence]({repository}/blob/v{version}/LICENSE), for commercial work as well. Pictures and films that you export are yours.

| Part | Licence |
|---|---|
| Grooveframe, its element, packages and studio | MIT |
| Cover artwork in `@grooveframe/presets` | MIT; original work for invented releases |
| three.js, in the engine | MIT |
| mediabunny, in `@grooveframe/export` | MPL 2.0 |
| client-zip, in `@grooveframe/export` and the studio | MIT |
| React, idb, in the studio | MIT, ISC |
| Schibsted Grotesk, on this site and in the studio | SIL Open Font License 1.1 |

The full texts lie beside the files: for the [engine](../v1/licenses.txt) and for the [studio](../studio/licenses.txt), each with the address of the source.
