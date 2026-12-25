# @grooveframe/core

The configuration format of [Grooveframe](https://jmjhocquard.github.io/grooveframe-next/): types, defaults, validation, JSON Schema and ready-made animations. No drawing, no dependencies; runs in browsers and on servers.

```ts
import { createAnimation, parseConfig } from '@grooveframe/core';

const { config, issues } = parseConfig({ size: 7, film: { enabled: true } });
const animation = createAnimation('turntable', config);
```

[Guide and reference](https://jmjhocquard.github.io/grooveframe-next/guide/javascript.html) · MIT licence
