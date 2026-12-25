## Ready-made

```html
<groove-frame front="cover.jpg" animation="turntable" alt="…"></groove-frame>
```

::animations

Some need something to move: opening needs a gatefold or a box, sliding out needs a sleeve, and closed film holds everything in place. `animationFits` tells whether an animation suits a scene.

In JavaScript they take a length, a speed, a direction and an easing. They start from the view of the scene they are made for:

```ts
import { createAnimation } from '@grooveframe/core';

const scene = { artwork, packaging: { type: 'gatefold' }, camera: { preset: 'three-quarter' } } as const;
record.config = { ...scene, animation: createAnimation('open-close', scene, { duration: 6, ease: 'spring' }) };
```

`direction: 'reverse'` turns a turntable the other way and makes an insertion out of an extraction.

## Your own timeline

An animation is a list of clips. Each moves one value of the pose, from one second to another:

```json
{
  "animation": {
    "duration": 6,
    "loop": true,
    "clips": [
      { "target": "record", "start": 0, "duration": 2, "from": 0, "to": 1, "ease": "spring" },
      { "target": "spin", "start": 0, "duration": 6, "from": 0, "to": -1080, "ease": "linear" },
      { "target": "record", "start": 4, "duration": 2, "from": 1, "to": 0, "ease": "smooth" }
    ]
  }
}
```

Between two clips a value keeps what the first one left. A loop is seamless when every value ends where it began; for turns that means full turns. The studio has a timeline for this, under Motion.

## Playing and pausing

Animations start by themselves, once the images are there, unless the visitor's system asks for less motion or the element has the attribute `paused`. Another animation starts at its beginning. After someone has pressed play or pause, or a script has called them, that choice also holds for the next animation. Unless you hide the controls, the element then shows a play button; `play()`, `pause()` and `currentTime` do the same from a script.

The picture depends only on the second, not on the speed of the computer. The same second always shows the same picture, which is what makes [exported films](export.html) match the page.
