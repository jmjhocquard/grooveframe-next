# @grooveframe/export

Films and numbered pictures of a [Grooveframe](https://jmjhocquard.github.io/grooveframe-next/) record, made in the browser.

```ts
import { exportVideo, videoSupport } from '@grooveframe/export';

const { mp4 } = await videoSupport(1920, 1920);
const film = await exportVideo(record, { width: 1920, height: 1920, format: mp4 ? 'mp4' : 'webm' });
```

`record` is a `<groove-frame>` element. Browsers differ in the formats they can write, so ask first.

[Guide and reference](https://jmjhocquard.github.io/grooveframe-next/guide/export.html) · MIT licence
