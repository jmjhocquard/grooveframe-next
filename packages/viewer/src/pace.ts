/** A picture that took longer than this, in milliseconds, was missed at 60 a second. */
const LATE = 26;

/** The middle one of some numbers. */
const middle = (values: readonly number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

/**
 * Chooses how many pixels to draw while something moves, from the time between pictures: fewer while the device cannot
 * keep up. Where fewer pixels do not make it faster, pixels are not the reason, for example when the system shows only 30
 * pictures a second to save power. Then all of them are drawn, and that time counts as normal.
 */
export class Pace {
  /** Share of the full width and height. */
  scale = 1;
  #late = LATE;
  #slow = 0;
  #fast = 0;
  #waited = false;
  /** Quick pictures in a row before more pixels are tried. Grows each time that turns out to be too many. */
  #patience = 60;
  #tried = false;
  /** The latest times, and what they were before the first reduction. */
  #recent: number[] = [];
  #before = 0;

  /** Takes the milliseconds since the previous picture. Returns whether `scale` has changed. */
  step(elapsed: number): boolean {
    // One long wait is a pause, such as a hidden tab. Several in a row are a device without a graphics processor.
    const paused = elapsed > 400 && !this.#waited;
    this.#waited = elapsed > 400;
    if (paused) return false;
    const crawling = elapsed > 100;
    this.#recent = [...this.#recent.slice(-10), elapsed];
    this.#slow = elapsed > this.#late ? this.#slow + (crawling ? 6 : 1) : Math.max(this.#slow - 1, 0);
    this.#fast = elapsed < 18 ? this.#fast + 1 : 0;
    const least = crawling ? 0.3 : 0.5;
    if (this.#slow > 12) {
      this.#slow = 0;
      const now = middle(this.#recent);
      if (this.scale > least) {
        if (this.scale === 1) this.#before = now;
        if (this.#tried) this.#patience = Math.min(this.#patience * 4, 3000);
        this.#tried = false;
        return this.#change(Math.max(this.scale * (crawling ? 0.6 : 0.8), least));
      }
      if (this.scale < 1 && now > this.#before * 0.9) {
        this.#late = Math.max(now * 1.3, LATE);
        return this.#change(1);
      }
    } else if (this.#fast > this.#patience) {
      this.#late = LATE;
      if (this.scale < 1) {
        this.#tried = true;
        return this.#change(Math.min(this.scale * 1.25, 1));
      }
    }
    return false;
  }

  #change(scale: number): true {
    this.scale = scale;
    this.#fast = 0;
    this.#recent = [];
    return true;
  }
}
