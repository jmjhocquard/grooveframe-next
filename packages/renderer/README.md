# @grooveframe/renderer

The engine of [Grooveframe](https://jmjhocquard.github.io/grooveframe-next/). Most pages want the element from `@grooveframe/viewer` instead: it adds loading near the screen, keyboard, words for screen readers and a fallback.

```ts
import { parseConfig } from '@grooveframe/core';
import { ProductView } from '@grooveframe/renderer';

const view = new ProductView(canvas);
view.resize(1200, 1200);
await view.apply(parseConfig({ film: { enabled: true } }).config);
```

[Guide and reference](https://jmjhocquard.github.io/grooveframe-next/guide/javascript.html) · MIT licence
