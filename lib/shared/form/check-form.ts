import type { FormItem, FormLayout } from "../../types/form";
import { isContainer } from "../language/resolve";

// A form's layout as the store keeps it: every value checked against the shape print lays out,
// and copied with its known keys only, so a stored form never carries what nothing reads.

/** The largest side of a form: a sheet of A3 and more, which no pre-printed form reaches. */
const MAX_SIDE_MM = 1000;
const MAX_ITEMS = 500;
const ID = /^[A-Za-z0-9_.-]{1,80}$/u;
const TEXT_LENGTH = 2000;
/** An image's `data:` URL: a logo or a stamp, not a photograph. */
const IMAGE_LENGTH = 1_000_000;

type Check = (value: unknown) => boolean;

const finite: Check = (value) =>
  typeof value === "number" && Number.isFinite(value);
const nonNegative: Check = (value) => finite(value) && (value as number) >= 0;
const positive: Check = (value) => finite(value) && (value as number) > 0;
const count: Check = (value) =>
  Number.isInteger(value) && (value as number) > 0;
const flag: Check = (value) => typeof value === "boolean";
const text: Check = (value) =>
  typeof value === "string" && value.length <= TEXT_LENGTH;
const oneOf =
  (...options: readonly string[]): Check =>
  (value) =>
    typeof value === "string" && options.includes(value);
const image: Check = (value) =>
  typeof value === "string" &&
  value.startsWith("data:image/") &&
  value.length <= IMAGE_LENGTH;
const bitmap: Check = (value) =>
  value === null ||
  (isContainer(value) &&
    !Array.isArray(value) &&
    count(value.width) &&
    count(value.height) &&
    typeof value.data === "string" &&
    value.data.length <= IMAGE_LENGTH);

const BOX: Readonly<Record<string, Check>> = {
  id: (value) => typeof value === "string" && ID.test(value),
  x: finite,
  y: finite,
  width: nonNegative,
  height: nonNegative,
};

// Each kind of item, its own keys and what they hold (print's `LabelItem`).
const KINDS: Readonly<
  Record<FormItem["type"], Readonly<Record<string, Check>>>
> = {
  text: {
    text,
    fontSize: positive,
    bold: flag,
    align: oneOf("left", "center", "right"),
    maxLines: count,
  },
  barcode: {
    symbology: oneOf("auto", "ean13", "ean8", "code128", "itf14", "gs1-128"),
    value: text,
    showText: flag,
  },
  qr: { value: text, ecc: oneOf("L", "M", "Q", "H") },
  datamatrix: { value: text, gs1: flag },
  line: {
    orientation: oneOf("horizontal", "vertical"),
    thickness: nonNegative,
  },
  box: { thickness: nonNegative, filled: flag },
  image: { src: image, bitmap },
};

/** The item with its known keys, or `null` when a value is not what print takes. */
const itemOf = (value: unknown): FormItem | null => {
  if (!isContainer(value) || Array.isArray(value)) return null;
  const { type } = value;
  if (typeof type !== "string" || !Object.hasOwn(KINDS, type)) return null;
  const checks = { ...BOX, ...KINDS[type as FormItem["type"]] };
  const item: Record<string, unknown> = { type };
  for (const [key, check] of Object.entries(checks)) {
    if (!check(value[key])) return null;
    item[key] = value[key];
  }
  return item as FormItem;
};

/**
 * A form's layout (print's `LabelTemplate`) checked and copied, or `null`: its size above 0 and
 * at most 1000 mm a side, at most 500 items, each of a kind print lays out with every value it
 * needs, the ids unique.
 */
const formOf = (value: unknown): FormLayout | null => {
  if (!isContainer(value) || Array.isArray(value)) return null;
  const { widthMm, heightMm, items } = value;
  const side = (mm: unknown): boolean =>
    positive(mm) && (mm as number) <= MAX_SIDE_MM;
  if (!side(widthMm) || !side(heightMm)) return null;
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return null;
  const checked = items.map(itemOf);
  if (checked.some((item) => item === null)) return null;
  const ids = new Set(checked.map((item) => (item as FormItem).id));
  if (ids.size !== checked.length) return null;
  // A copy through JSON: the stored form never shares an object with the caller's.
  return JSON.parse(
    JSON.stringify({ widthMm, heightMm, items: checked })
  ) as FormLayout;
};

export { formOf };
