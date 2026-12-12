import type { FieldPath } from "./ast";

/** No value under that path (not the same as a value that is `undefined`). */
const NOT_FOUND = Symbol("doc-template.not-found");

/** The items of the loops around a node, the innermost first. */
type LoopScope = {
  /** The name the item is read by. */
  alias: string;
  item: unknown;
  /** From 0. */
  index: number;
  /** The number of items. */
  count: number;
  parent: LoopScope | null;
};

// Only data is read: arrays and plain objects (a null prototype included, as node:sqlite
// returns rows), and only their own properties. A class instance, a function or a prototype is
// never entered, so no template reaches `constructor`, `__proto__` or a method.
const isContainer = (value: unknown): value is Record<string, unknown> => {
  if (Array.isArray(value)) return true;
  if (typeof value !== "object" || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

/**
 * The value under `segments[from…]`. A key with dots of its own (`"musteri.ad"`, the flat
 * values of a message) is found too: the longest run of parts that is a key wins, and a run
 * that leads nowhere gives way to a shorter one.
 */
const lookup = (
  value: unknown,
  segments: readonly string[],
  from: number
): unknown => {
  if (from === segments.length) return value;
  if (!isContainer(value)) return NOT_FOUND;
  for (let to = segments.length; to > from; to -= 1) {
    const key = segments.slice(from, to).join(".");
    if (Object.hasOwn(value, key)) {
      const found = lookup(value[key], segments, to);
      if (found !== NOT_FOUND) return found;
    }
  }
  return NOT_FOUND;
};

/** The value a path names: a loop value, a loop item's field, or a field of the data. */
const resolvePath = (
  path: FieldPath,
  data: unknown,
  scope: LoopScope | null
): unknown => {
  if (path.meta !== null) {
    if (scope === null) return NOT_FOUND;
    switch (path.meta) {
      case "index":
        return scope.index;
      case "number":
        return scope.index + 1;
      case "first":
        return scope.index === 0;
      case "last":
        return scope.index === scope.count - 1;
      default:
        return scope.count;
    }
  }
  const [head] = path.segments;
  for (let loop = scope; loop !== null; loop = loop.parent) {
    if (loop.alias === head) return lookup(loop.item, path.segments, 1);
  }
  return lookup(data, path.segments, 0);
};

/**
 * A condition's answer: no for an absent value, `null`, `false`, `0`, `0n`, `NaN`, an empty
 * text and an empty list; yes for anything else.
 */
const isTruthy = (value: unknown): boolean => {
  if (value === NOT_FOUND) return false;
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value);
};

export type { LoopScope };
export { isContainer, isTruthy, NOT_FOUND, resolvePath };
