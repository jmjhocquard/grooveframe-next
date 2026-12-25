# @grooveframe/viewer

The `<groove-frame>` element of [Grooveframe](https://jmjhocquard.github.io/grooveframe-next/): a realistic vinyl record and its packaging on any page.

```ts
import { mount } from '@grooveframe/viewer';

mount(document.querySelector('#stage'), {
  artwork: { front: { src: '/cover.jpg' } },
  records: [{ colors: [{ color: '#c93a22' }] }],
}, { alt: 'Signal Garden, on red vinyl' });
```

Pages without a build step copy the folder `standalone` and name one file:

```html
<script type="module" src="/grooveframe/grooveframe.js"></script>
<groove-frame front="cover.jpg" vinyl="#c93a22" alt="Signal Garden, on red vinyl"></groove-frame>
```

[Guide and reference](https://jmjhocquard.github.io/grooveframe-next/guide/element.html) · MIT licence
