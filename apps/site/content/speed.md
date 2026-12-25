## Browsers

Chrome and Edge 119, Firefox 124, Safari 17.4, and anything newer. WebGL 2 is needed. The tests run in Chromium, Firefox and WebKit, the engines of these browsers, on Linux. Safari itself and real phones have not been tested yet; [tell us]({repository}/issues) what you see there.

Where WebGL is missing, `grooveframe:error` fires after a few attempts, about four seconds, and the content of the element stays: a picture of the cover, if you put one there.

Films depend on the encoder of the browser. [Ask before you offer one](export.html).

## What it costs

| | |
|---|---|
| Before a record is near | about 6 KB, compressed |
| Engine, once per page | about 200 KB, compressed |
| Graphics contexts | one for all records of a page |

The engine draws only when something changes. At rest it averages 24 frames for clean edges and glints, then stops. Out of sight nothing runs. Removing the element frees its memory.

One frame of 1600 by 1600 pixels took between 6 and 10 milliseconds on a Radeon RX 9070 XT, depending on the pattern of the vinyl: black and swirls are the fastest, splatter and four marbled colours the slowest. That is a fast desktop card. On a slower device the element draws with fewer pixels while something moves and with all of them at rest. Where the system itself shows only 30 pictures a second, as some phones do to save power, it keeps all its pixels.

## Keeping a page light

- Keep `loading="lazy"`, the default, for everything below the first screen.
- Put an `<img>` inside the element. Visitors see the cover at once.
- Covers of 2000 pixels are enough for a record that fills the screen.
- A small record in a list needs neither `controls` nor an animation.

## When the graphics card gives up

A browser can take the graphics context away, for example when a phone wakes up. The element draws everything again when it comes back.
