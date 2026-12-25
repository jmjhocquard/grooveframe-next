type Bytes = Uint8Array<ArrayBuffer>;

/** What is needed of a `Response`. This package has no types of the browser. */
export interface Answer {
  readonly body: {
    getReader(): {
      read(): Promise<{ readonly done: boolean; readonly value?: Bytes | undefined }>;
      cancel(): Promise<void>;
    };
  } | null;
}

/**
 * Reads an answer from the network, but no more of it than allowed. Neither the announced length nor the compressed one can
 * be trusted, so the bytes are counted as they come. Resolves to nothing when there are too many.
 */
export async function readLimited(answer: Answer, most: number): Promise<Bytes[] | undefined> {
  const parts: Bytes[] = [];
  const reader = answer.body?.getReader();
  if (!reader) return parts;
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return parts;
    if (!value) continue;
    size += value.length;
    if (size > most) {
      await reader.cancel().catch(() => {});
      return undefined;
    }
    parts.push(value);
  }
}
