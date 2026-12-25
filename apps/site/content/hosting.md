## The files

`standalone` in the package `@grooveframe/viewer`, also attached to every [release]({repository}/releases), holds everything a site needs. Copy the folder as it is; the files find each other.

| File | For |
|---|---|
| `grooveframe.js` | Registers the element. The only file you name |
| `runtime-….js`, `src-….js` | The engine, loaded when needed |
| `embed.html`, `embed.js` | The page for iframes. Leave them out if you use none: anyone can link to `embed.html` with a configuration of their own |
| `licenses.txt` | Licence texts to keep with the files |

The names of the engine's files change with their content, so they may be cached for ever. `grooveframe.js` keeps its name.

## Images from another address

A browser lets WebGL use an image only if its server allows it:

```http
Access-Control-Allow-Origin: https://your-site.example
```

Without this header the record appears with a plain cover, and `grooveframe:notes` says which image is missing and why.

## Content security policy

```http
Content-Security-Policy: script-src 'self' {site}; connect-src 'self' https://images.example; img-src 'self' blob:
```

- `script-src`: the address of the files, unless you host them yourself.
- `connect-src`: the addresses of images and configurations, because both are fetched.
- `img-src blob:` for covers in SVG.

The element needs no inline script or style, and nothing is evaluated from text. `embed.html` has one inline style of its own.

## What it does with foreign data

A configuration is data only. It cannot carry scripts, every value is checked against the format, and addresses other than `https:`, `http:`, `blob:` and `data:` images are refused. SVG files are drawn as images, where scripts and links to other files do not run.

There are no cookies, no telemetry and no requests other than those for your images, your configuration and the files above. The studio keeps projects in the storage of the browser and uploads nothing.

Report a security problem privately, as described in [SECURITY.md]({repository}/blob/v{version}/SECURITY.md).
