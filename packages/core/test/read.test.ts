import { expect, it, vi } from 'vitest';
import { readLimited } from '../src/read.js';

const stream = (parts: number, stopped = () => {}) => {
  let sent = 0;
  return new Response(
    new ReadableStream({
      pull(to) {
        if (sent++ < parts) to.enqueue(new Uint8Array(100));
        else to.close();
      },
      cancel: stopped,
    }),
  );
};

it('reads everything up to the limit', async () => {
  const parts = await readLimited(stream(10), 1000);
  expect(new Blob(parts).size).toBe(1000);
  expect(await readLimited(new Response(null), 10)).toEqual([]);
});

it('stops an endless answer instead of collecting it', async () => {
  const stopped = vi.fn();
  expect(await readLimited(stream(Number.POSITIVE_INFINITY, stopped), 1000)).toBeUndefined();
  expect(stopped).toHaveBeenCalledTimes(1);
});
