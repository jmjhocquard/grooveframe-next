The studio exports everything on this page without code, under Export.

## A picture

```ts
const blob = await record.toBlob({ width: 3000, height: 3000 });
const clear = await record.toBlob({ width: 2000, height: 2000, type: 'image/webp', transparent: true });
```

Pictures can be larger than the screen and larger than what the graphics card draws at once: they are put together from tiles, up to 16384 on a side where the browser allows it. The picture shows the view as the visitor has turned it, at the present moment of the animation. With `time` it shows that second of the animation instead, seen from the configured view, like the pictures of a film. `samples` sets how many frames are averaged for each pixel; more makes glints in the grooves cleaner and takes longer.

JPEG has no transparency and always gets the backdrop.

## A film

::install viewer export

```ts
import { createAnimation } from '@grooveframe/core';
import { exportVideo, videoSupport } from '@grooveframe/export';

const { mp4, webm, transparent } = await videoSupport(1920, 1920);
const film = await exportVideo(record, {
  width: 1920,
  height: 1920,
  fps: 30,
  format: mp4 ? 'mp4' : 'webm',
  animation: createAnimation('turntable', scene),
  motionBlur: 0.5,
  onProgress: (share) => { progress.value = share; },
  signal: stop.signal,
});
```

`scene` is the configuration of the record, `progress` a `<progress>` of your page, and `stop` an `AbortController` whose `abort()` ends the work. Without `animation` the film shows the record's own, and fails if it has none. A film starts from the configured view, not from the one the visitor has turned to.

Every picture is drawn at its exact moment and none is left out, however slow the computer is. A film takes longer than it lasts, and `onProgress` tells how far it is.

Browsers differ in what they can write, also by size, so ask `videoSupport` first. If a browser cannot write the format you ask for, the export fails and says why. It never changes format or size on its own.

A film needs an even width and height. `detail` is `medium`, `high` or `very-high`; the file grows with it. Pictures and WebM follow `background.transparent` of the scene unless you set `transparent`, where the browser can write that. MP4 has no transparency and always shows the backdrop.

## Numbered pictures

For video editors and turntable viewers, and for browsers without a video encoder:

```ts
import { exportPictures } from '@grooveframe/export';

const zip = await exportPictures(record, { width: 1200, height: 1200, fps: 24, type: 'image/png', name: 'signal' });
```

The pictures stay in memory until the file is complete. A minute at 60 pictures a second and 4K can be too much for that: take large ones one by one, as below.

## An encoder of your own

`record.sequence()` hands over one canvas after the other. It stops when you leave the loop.

```ts
for await (const { canvas, index, count, time } of record.sequence({ width: 800, height: 800, fps: 25 })) {
  await encoder.add(canvas, time);
}
```

GIF is not offered: with 256 colours, the reflections in the grooves break into bands. GLB is not offered either, because grooves, film and light are drawn by programs that the format cannot carry.
