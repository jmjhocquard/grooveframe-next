/** Where the screen curve starts to bend. Below it, a colour reaches the screen unchanged. */
export const SHOULDER = 0.8;
const SPAN = 1 - SHOULDER;
/** Light beyond this spills into the other colours. White on screen needs less, so no backdrop is touched. */
export const SPILL = 1.6;
/** How far the strongest channel sets the measure for the others, which keeps the hue of what is very bright. */
export const HUE = 0.75;

type Rgb = readonly [number, number, number];

const bent = (x: number): number =>
  x <= SHOULDER ? x : SHOULDER + SPAN * (1 - Math.exp(-(x - SHOULDER) / SPAN));

/** The light that the curve turns into `value`. White itself is never reached: the end is what rounds to 255. */
export const beforeShoulder = (value: number): number =>
  value <= SHOULDER ? value : SHOULDER - SPAN * Math.log(1 - (Math.min(value, 0.9957) - SHOULDER) / SPAN);

/** The curve of the display shader, for light below `SPILL`. */
export function onScreen(light: Rgb): [number, number, number] {
  const peak = Math.max(...light);
  const scale = peak > SHOULDER ? bent(peak) / peak : 1;
  return light.map((x) => (1 - HUE) * bent(x) + HUE * x * scale) as [number, number, number];
}

/** The light that `onScreen` turns into a colour. */
export function beforeScreen(color: Rgb): [number, number, number] {
  const peak = beforeShoulder(Math.max(...color));
  if (peak <= SHOULDER) return [...color];
  const scale = bent(peak) / peak;
  return color.map((value) => {
    let [low, high] = [0, peak];
    for (let i = 0; i < 40; i++) {
      const middle = (low + high) / 2;
      if ((1 - HUE) * bent(middle) + HUE * middle * scale < value) low = middle;
      else high = middle;
    }
    return high;
  }) as [number, number, number];
}
