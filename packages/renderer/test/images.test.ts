import { Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Shared } from '../src/host.js';
import { SceneImages } from '../src/images.js';

/** A cache whose images arrive when the test says so. */
function cache() {
  const loads: { url: string; texture: Texture; arrive: () => void; fail: () => void }[] = [];
  const released: string[] = [];
  return {
    loads,
    released,
    acquire: (url: string) =>
      new Promise<Texture>((done, fail) => {
        const texture = new Texture();
        loads.push({ url, texture, arrive: () => done(texture), fail: () => fail(new Error('gone')) });
      }),
    release: (url: string) => void released.push(url),
  };
}
const load = (from: ReturnType<typeof cache>, i: number) => from.loads[i] as (typeof from.loads)[number];
/** Whether a promise has resolved by now. */
async function done(promise: Promise<unknown>) {
  let yes = false;
  promise.then(() => {
    yes = true;
  });
  await new Promise((next) => setTimeout(next));
  return yes;
}

describe('images of a scene', () => {
  it('waits for an image that an earlier change began to load', async () => {
    const from = cache();
    const images = new SceneImages(from);
    const first = images.want(['x'], () => {});
    const second = images.want(['x'], () => {});
    expect(from.loads).toHaveLength(1);
    expect(await done(second)).toBe(false);
    load(from, 0).arrive();
    expect(await done(first)).toBe(true);
    expect(await done(second)).toBe(true);
    expect(images.at('front', 'x')).toBe(load(from, 0).texture);
  });

  it('tells about a failure whoever waited for the image', async () => {
    const from = cache();
    const images = new SceneImages(from);
    images.want(['x'], () => {});
    const second = images.want(['x'], () => {});
    load(from, 0).fail();
    await second;
    expect(images.failures(['x'])).toEqual(['The image could not be shown: x']);
    // It is tried again, and nothing that failed is given back.
    images.want(['x'], () => {});
    expect(from.loads).toHaveLength(2);
    expect(from.released).toEqual([]);
  });

  it.each(['arrive', 'fail'] as const)('ignores an old loading that ends late: %s', async (end) => {
    const from = cache();
    const images = new SceneImages(from);
    const changed = vi.fn();
    images.want(['x'], changed);
    await images.want([], () => {});
    expect(from.released).toEqual(['x']);
    const again = images.want(['x'], changed);
    load(from, 0)[end]();
    expect(await done(again)).toBe(false);
    expect(changed).not.toHaveBeenCalled();
    expect(images.at('front', 'x')).toBeUndefined();
    load(from, 1).arrive();
    await again;
    expect(images.at('front', 'x')).toBe(load(from, 1).texture);
    expect(images.failures(['x'])).toEqual([]);
  });

  it('keeps the old image in its place until the new one is there', async () => {
    const from = cache();
    const images = new SceneImages(from);
    const first = images.want(['x'], () => {});
    load(from, 0).arrive();
    await first;
    const old = images.at('front', 'x');
    const second = images.want(['y'], () => {});
    const third = images.want(['y', 'z'], () => {});
    expect(images.at('front', 'y')).toBe(old);
    expect(images.at('back', 'z')).toBeUndefined();
    load(from, 1).arrive();
    // The first change is through, but a newer one still waits: nothing is let go yet.
    await second;
    expect(from.released).toEqual([]);
    expect(images.at('front', 'y')).toBe(load(from, 1).texture);
    load(from, 2).arrive();
    await third;
    expect(from.released).toEqual(['x']);
    expect(images.at('front', undefined)).toBeUndefined();
  });

  it('does not leave the old image where the new one failed', async () => {
    const from = cache();
    const images = new SceneImages(from);
    const first = images.want(['x'], () => {});
    load(from, 0).arrive();
    await first;
    images.at('front', 'x');
    const second = images.want(['y'], () => {});
    load(from, 1).fail();
    await second;
    expect(images.at('front', 'y')).toBeUndefined();
  });

  it('gives everything back at the end, also what is still loading', async () => {
    const from = cache();
    const images = new SceneImages(from);
    const changed = vi.fn();
    images.want(['x', 'y'], changed);
    load(from, 0).arrive();
    await done(Promise.resolve());
    images.dispose();
    load(from, 1).arrive();
    await done(Promise.resolve());
    expect(from.released).toEqual(['x', 'y']);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});

describe('shared things', () => {
  it('are made once, and freed with their last user', () => {
    const shared = new Shared<{ dispose(): void }>();
    const make = vi.fn(() => ({ dispose: vi.fn() }));
    const [a, b] = [shared.take('k', make), shared.take('k', make)];
    expect(make).toHaveBeenCalledTimes(1);
    expect(b.value).toBe(a.value);
    a.release();
    expect(a.value.dispose).not.toHaveBeenCalled();
    b.release();
    expect(a.value.dispose).toHaveBeenCalledTimes(1);
    expect(shared.take('k', make).value).not.toBe(a.value);
  });

  it('can be asked whether they are still the ones to use', () => {
    const shared = new Shared<{ dispose(): void }>();
    const make = () => ({ dispose: vi.fn() });
    const { value, release } = shared.take('k', make);
    expect([shared.holds('k', value), shared.holds('other', value)]).toEqual([true, false]);
    shared.forget();
    expect(shared.holds('k', value)).toBe(false);
    shared.take('k', make);
    expect(shared.holds('k', value)).toBe(false);
    release();
  });

  it('are made new after a lost context, without mixing up the users', () => {
    const shared = new Shared<{ dispose(): void }>();
    const make = () => ({ dispose: vi.fn() });
    const old = shared.take('k', make);
    shared.forget();
    const fresh = shared.take('k', make);
    old.release();
    expect(fresh.value).not.toBe(old.value);
    expect(shared.take('k', make).value).toBe(fresh.value);
  });
});
