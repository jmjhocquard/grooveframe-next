/**
 * A small validator for configurations written by people. It never throws and never rejects a whole document: a wrong
 * value is replaced by its default and reported with its path, so an embed always shows something.
 *
 * The same description yields the TypeScript type, the defaults and a JSON Schema for editors.
 */
export interface Issue {
  /** Where, as in `stickers[1].width`. Empty for the document itself. */
  readonly path: string;
  readonly message: string;
}

export interface Schema<T> {
  parse(input: unknown, path: string, issues: Issue[]): T;
  /** What of a value differs from the defaults, or undefined when nothing does. Reading it gives the value again. */
  short(value: unknown): unknown;
  json(): Record<string, unknown>;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

/** Every level may be left out, as in a hand-written configuration. */
export type Partially<T> = T extends readonly (infer U)[]
  ? readonly Partially<U>[]
  : T extends object
    ? { readonly [K in keyof T]?: Partially<T[K]> | undefined }
    : T;

const unless = (fallback: unknown) => (value: unknown) => (value === fallback ? undefined : value);

/** The short form of something that must not vanish. */
const kept = (schema: Schema<unknown>, value: unknown) =>
  schema.short(value) ?? (typeof value === 'object' ? {} : value);

const show = (value: unknown) => {
  const text = typeof value === 'string' ? `"${value}"` : String(JSON.stringify(value) ?? value);
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
};

export function number(fallback: number, min: number, max: number, about: string): Schema<number> {
  return {
    parse(input, path, issues) {
      if (input === undefined) return fallback;
      if (typeof input !== 'number' || !Number.isFinite(input)) {
        issues.push({ path, message: `expected a number, got ${show(input)}` });
        return fallback;
      }
      if (input < min || input > max) {
        issues.push({ path, message: `${input} is outside ${min} to ${max}` });
        return Math.min(Math.max(input, min), max);
      }
      return input;
    },
    short: unless(fallback),
    json: () => ({ type: 'number', minimum: min, maximum: max, default: fallback, description: about }),
  };
}

/** A number without a fraction, for things that are counted. */
export function whole(fallback: number, min: number, max: number, about: string): Schema<number> {
  const plain = number(fallback, min, max, about);
  return {
    ...plain,
    parse(input, path, issues) {
      const value = plain.parse(input, path, issues);
      if (Number.isInteger(value)) return value;
      issues.push({ path, message: `${value} is not a whole number` });
      return Math.round(value);
    },
    json: () => ({ ...plain.json(), type: 'integer' }),
  };
}

export function flag(fallback: boolean, about: string): Schema<boolean> {
  return {
    parse(input, path, issues) {
      if (input === undefined) return fallback;
      if (typeof input === 'boolean') return input;
      issues.push({ path, message: `expected true or false, got ${show(input)}` });
      return fallback;
    },
    short: unless(fallback),
    json: () => ({ type: 'boolean', default: fallback, description: about }),
  };
}

export function text(fallback: string, about: string, maxLength = 4096): Schema<string> {
  return {
    parse(input, path, issues) {
      if (input === undefined) return fallback;
      if (typeof input === 'string' && input.length <= maxLength) return input;
      issues.push({
        path,
        message:
          typeof input === 'string'
            ? `longer than ${maxLength} characters`
            : `expected text, got ${show(input)}`,
      });
      return fallback;
    },
    short: unless(fallback),
    json: () => ({ type: 'string', default: fallback, maxLength, description: about }),
  };
}

const hex = /^#[0-9a-f]{6}$/i;
export function color(fallback: string, about: string): Schema<string> {
  return {
    parse(input, path, issues) {
      if (input === undefined) return fallback;
      if (typeof input === 'string') {
        if (hex.test(input)) return input.toLowerCase();
        if (/^#[0-9a-f]{3}$/i.test(input))
          return `#${[...input.slice(1)].map((c) => c + c).join('')}`.toLowerCase();
      }
      issues.push({ path, message: `expected a colour such as #1a2b3c, got ${show(input)}` });
      return fallback;
    },
    short: unless(fallback),
    json: () => ({
      type: 'string',
      pattern: '^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$',
      default: fallback,
      description: about,
    }),
  };
}

export function choice<const T extends readonly (string | number)[]>(
  options: T,
  fallback: T[number],
  about: string,
): Schema<T[number]> {
  return {
    parse(input, path, issues) {
      if (input === undefined) return fallback;
      if (options.includes(input as T[number])) return input as T[number];
      issues.push({ path, message: `expected one of ${options.map(show).join(', ')}, got ${show(input)}` });
      return fallback;
    },
    short: unless(fallback),
    json: () => ({ enum: [...options], default: fallback, description: about }),
  };
}

export function list<T>(
  item: Schema<T>,
  fallback: readonly unknown[],
  max: number,
  about: string,
): Schema<readonly T[]> {
  return {
    parse(input, path, issues) {
      let source = input ?? fallback;
      if (!Array.isArray(source)) {
        issues.push({ path, message: `expected a list, got ${show(input)}` });
        source = fallback;
      }
      const items = source as readonly unknown[];
      if (items.length > max)
        issues.push({ path, message: `holds ${items.length} items; only ${max} are used` });
      return items.slice(0, max).map((value, i) => item.parse(value, `${path}[${i}]`, issues));
    },
    short(value) {
      if (!Array.isArray(value)) return undefined;
      const base = fallback.map((each) => kept(item, item.parse(each, '', [])));
      const items = value.map((each) => kept(item, each));
      return JSON.stringify(items) === JSON.stringify(base) ? undefined : items;
    },
    json: () => ({ type: 'array', items: item.json(), maxItems: max, default: fallback, description: about }),
  };
}

/** A value that may be absent, given as null. */
export function optional<T>(inner: Schema<T>): Schema<T | null> {
  return {
    parse: (input, path, issues) =>
      input === undefined || input === null ? null : inner.parse(input, path, issues),
    // Being there says something by itself, even when it equals the default of the inner type.
    short: (value) => (value === undefined || value === null ? undefined : kept(inner, value)),
    json: () => ({ anyOf: [inner.json(), { type: 'null' }], default: null }),
  };
}

type Shape = Record<string, Schema<unknown>>;
export function object<S extends Shape>(
  shape: S,
  about = '',
): Schema<{ readonly [K in keyof S]: Infer<S[K]> }> {
  return {
    parse(input, path, issues) {
      let source: Record<string, unknown> = {};
      if (typeof input === 'object' && input !== null && !Array.isArray(input))
        source = input as typeof source;
      else if (input !== undefined)
        issues.push({ path, message: `expected a group of settings, got ${show(input)}` });
      const at = (key: string) => (path ? `${path}.${key}` : key);
      for (const key of Object.keys(source)) {
        if (!Object.hasOwn(shape, key)) issues.push({ path: at(key), message: 'unknown setting' });
      }
      return Object.fromEntries(
        Object.entries(shape).map(([key, schema]) => [
          key,
          schema.parse(Object.hasOwn(source, key) ? source[key] : undefined, at(key), issues),
        ]),
      ) as { [K in keyof S]: Infer<S[K]> };
    },
    short(value) {
      if (typeof value !== 'object' || value === null) return undefined;
      const entries = Object.entries(shape)
        .map(([key, schema]) => [key, schema.short((value as Record<string, unknown>)[key])] as const)
        .filter(([, each]) => each !== undefined);
      return entries.length ? Object.fromEntries(entries) : undefined;
    },
    json: () => ({
      type: 'object',
      ...(about ? { description: about } : {}),
      additionalProperties: false,
      properties: Object.fromEntries(Object.entries(shape).map(([key, schema]) => [key, schema.json()])),
    }),
  };
}
