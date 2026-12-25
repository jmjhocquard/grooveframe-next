/** Reading, changing and explaining single values of a configuration by their path, such as `records.0.scale`. */
import { configJsonSchema, type GrooveframeConfig } from '@grooveframe/core';

/** What the format says about one value. */
export interface Rule {
  readonly type?: string;
  readonly enum?: readonly (string | number)[];
  readonly default?: unknown;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly maxLength?: number;
  readonly maxItems?: number;
  readonly description?: string;
}
interface Node extends Rule {
  readonly properties?: Readonly<Record<string, Node>>;
  readonly items?: Node;
  readonly anyOf?: readonly Node[];
}

const schema = configJsonSchema() as Node;
const rules = new Map<string, Rule>();

export function ruleOf(path: string): Rule {
  // Every item of a list follows the same rule.
  const key = path.replace(/\.\d+/g, '.0');
  const known = rules.get(key);
  if (known) return known;
  let node: Node | undefined = schema;
  for (const step of key.split('.')) {
    node = /^\d+$/.test(step) ? node?.items : node?.properties?.[step];
    node = node?.anyOf?.[0] ?? node;
  }
  if (!node) throw new Error(`The format has no value at ${path}.`);
  rules.set(key, node);
  return node;
}

type Container = Readonly<Record<string, unknown>>;

export function valueAt(config: GrooveframeConfig, path: string): unknown {
  let value: unknown = config;
  for (const step of path.split('.')) value = (value as Container | null | undefined)?.[step];
  return value;
}

/** A copy with one value changed. Everything beside the path is shared with the original. */
export function withValue<T>(from: T, path: string, value: unknown): T {
  const change = (node: unknown, steps: readonly string[]): unknown => {
    const [step, ...rest] = steps;
    if (step === undefined) return value;
    const inner = change((node as Container | null | undefined)?.[step], rest);
    if (Array.isArray(node)) return node.map((each, i) => (String(i) === step ? inner : each));
    return { ...(node as object), [step]: inner };
  };
  return change(from, path.split('.')) as T;
}

/**
 * Where a path of one configuration leads in a later one. An item of a list is followed to its new place; nothing if it was
 * removed. An item that was changed itself counts as the same as long as its place did not go to another one.
 */
export function followed(
  path: string,
  before: GrooveframeConfig,
  now: GrooveframeConfig,
): string | undefined {
  const [list, place, ...rest] = path.split('.');
  if ((list !== 'stickers' && list !== 'records') || place === undefined) return path;
  const [old, present]: (readonly unknown[])[] = [before[list], now[list]];
  const item = old?.[Number(place)];
  const found = present?.indexOf(item) ?? -1;
  if (found >= 0) return [list, found, ...rest].join('.');
  const there = present?.[Number(place)];
  return there && present?.length === old?.length && !old?.includes(there) ? path : undefined;
}

export const without = <T>(list: readonly T[], index: number): T[] => list.filter((_, i) => i !== index);

/** Moves an item of a list, keeping it inside. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const rest = without(list, from);
  const item = list[from];
  if (item !== undefined) rest.splice(Math.min(Math.max(to, 0), rest.length), 0, item);
  return rest;
}
