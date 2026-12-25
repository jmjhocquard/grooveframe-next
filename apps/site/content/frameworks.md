Complete projects for all of these are in [the folder of examples]({repository}/tree/v{version}/examples).

## React

::install viewer react

For React 19.

```tsx
import { Grooveframe, type GrooveframeElement } from '@grooveframe/react';
import { useRef } from 'react';

export function Product({ cover, color }: { cover: string; color: string }) {
  const record = useRef<GrooveframeElement>(null);
  return (
    <>
      <Grooveframe
        ref={record}
        alt="Signal Garden"
        style={{ width: '100%', aspectRatio: '1' }}
        config={{ artwork: { front: { src: cover } }, records: [{ colors: [{ color }] }] }}
        onReady={() => console.log('on screen')}
      />
      <button type="button" onClick={() => record.current?.turnTo(180)}>Show the back</button>
    </>
  );
}
```

`config` is compared by content, so writing it inline costs nothing. The component renders on the server and comes to life in the browser. `animation="turntable"` plays a [ready-made animation](movement.html).

| Property | Is called with |
|---|---|
| `onReady` | `{ config }` |
| `onNotes` | `{ issues, notes }` |
| `onError` | `{ error }` |
| `onView` | `{ yaw, pitch, zoom }` |
| `onPlay`, `onPause` | nothing |

In Next.js, put it in a file that starts with `'use client'`.

## Vue

Tell the compiler that the tag is not a Vue component, then use the element:

```ts
// vite.config.ts
vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === 'groove-frame' } } })
```

```vue
<script setup lang="ts">
import { defineGrooveframe } from '@grooveframe/viewer';

defineGrooveframe();
const props = defineProps<{ cover: string }>();
</script>

<template>
  <groove-frame :config.prop="{ artwork: { front: { src: props.cover } } }" alt="Signal Garden" />
</template>
```

`.prop` hands over the object itself; an attribute would turn it into text.

## Svelte

```svelte
<script lang="ts">
  import '@grooveframe/viewer/auto';
  let { cover } = $props();
  const config = $derived({ artwork: { front: { src: cover } } });
</script>

<groove-frame {config} alt="Signal Garden"></groove-frame>
```

## Astro

Write the element with its configuration into the page. The cover shows without JavaScript, and the script brings the record.

```astro
---
const { cover, title } = Astro.props;
const scene = JSON.stringify({ artwork: { front: { src: cover } } }).replaceAll('<', '\\u003c');
---
<groove-frame alt={title}>
  <script is:inline type="application/json" set:html={scene} />
  <img src={cover} alt={title} />
</groove-frame>
<script>
  import '@grooveframe/viewer/auto';
</script>
```

Escape `<` in JSON that you write into a page, as above. Otherwise a title could end the script and add markup of its own.
