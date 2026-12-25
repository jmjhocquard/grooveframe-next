## For people who do not see the picture

`alt` describes the product. Write what matters on your page: "Signal Garden by the Ada Verhoeven Quartet, on red vinyl", not "3D view". Without it the element says "Vinyl record and its packaging".

What is printed on a cover is an image to a screen reader. Put title, artist and track list into the page as text.

## Keyboard

The product takes the focus once. Then:

| Key | Does |
|---|---|
| Arrow keys | Turn it. With Shift in larger steps |
| `+` and `-` | Zoom |
| `Home` | Back to the first view |

Some screen readers keep the arrow keys for themselves until their focus or forms mode is on.

The buttons for playing, turning, tilting and resetting follow in the order of the page. They measure 40 by 40 pixels, so nothing depends on dragging. In a viewer less than 300 pixels wide they shrink to 32, and below 210 to 24, so that the record stays visible. With `controls="full"` there are also buttons for zooming. On a touch screen they are the only way to come closer, so use them where details matter. `controls="none"` takes all of them away: offer buttons of your own that call `turnTo`. Page keys still scroll, and on a touch screen a vertical swipe scrolls the page.

## Movement

If the system asks for less motion, no animation starts by itself, the product does not lean towards the mouse, and it stops as soon as it is let go. The play button still works.

## Contrast

Controls are white on dark and can be [recoloured](element.html). In high-contrast mode they get a border. The focus ring is white beside black, so that one of the two shows on any picture; `--grooveframe-focus` replaces the white.

## How this was checked

Automatic checks with axe run on the element and on the studio, as part of the tests. They find missing names and weak contrast, not everything. No one who uses a screen reader every day has tested it yet. If something gets in your way, please [open an issue]({repository}/issues).
