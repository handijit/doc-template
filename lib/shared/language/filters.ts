import type { Format } from "@handijitcom/app-kit";
import type {
  Kurus,
  Pct2,
  Ppm,
  Price4,
  Qty4,
  Rate6,
} from "@handijitcom/decimal";
import {
  formatIban,
  formatPhone,
  liraInWords,
  toLowerTr,
  toTitleTr,
  toUpperTr,
} from "@handijitcom/tr";

import type { ChartKind } from "../graphics/chart";
import { chartImage, DEFAULT_SIZES } from "../graphics/chart";
import { barcodeImage, qrImage } from "../graphics/codes";
import type { DocTemplateTexts } from "../texts/texts";
import { formatVerificationCode } from "../verification/verification-code";

/**
 * A program's own format: the value and the values given to it (texts, whole numbers, or
 * fields' values) in; a text, a whole number, or nothing (`null`, `undefined`: printed empty)
 * out. In an HTML template the result is escaped like every other value, so a format never
 * writes markup.
 */
type TemplateFilter = (
  value: unknown,
  ...args: unknown[]
) => string | number | null | undefined;

/** What the formats need from a render. */
type FilterContext = {
  /** The formatters of the program's locale and company (`createFormat` of app-kit). */
  format: Format;
  /** The words a yes/no value prints as. */
  texts: DocTemplateTexts;
  /** The format's empty mark. */
  empty: string;
};

/** What a value given to a built-in format must be. */
type ArgumentSpec =
  { kind: "text" } | { kind: "integer"; min: number; max: number };

/** A built-in format. Any error it throws is a value it cannot format. */
type BuiltinFilter = {
  /** The values it takes, in order. */
  args: readonly ArgumentSpec[];
  /** How many of them must be given. */
  required: number;
  apply: (
    value: unknown,
    args: readonly unknown[],
    context: FilterContext
  ) => unknown;
};

const TEXT: ArgumentSpec = { kind: "text" };
// The scales @handijitcom/decimal knows.
const SCALE_ARG: ArgumentSpec = { kind: "integer", min: 0, max: 20 };
// A unit shows 0 to 4 of a Qty4's decimals.
const UNIT_DECIMALS: ArgumentSpec = { kind: "integer", min: 0, max: 4 };
// A chart's width or height on the page, in millimetres.
const CHART_MM: ArgumentSpec = { kind: "integer", min: 20, max: 400 };
// Only an image the document carries itself: a printed page loads nothing from anywhere, and
// the document's policy refuses any other source too.
const DATA_IMAGE =
  /^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/;

// The renderer turns any error of a built-in into the template's `invalid-value`, with the
// field and the format; this message is for a debugger only.
const invalid = (expected: string, value: unknown): never => {
  throw new TypeError(`expected ${expected}, received ${typeof value}`);
};

/** A stored number at a scale: a safe integer, or `null` for the empty mark. */
const scaledOf = (value: unknown): number | null =>
  value === null || value === undefined
    ? null
    : typeof value === "number" && Number.isSafeInteger(value)
      ? value
      : invalid("a safe integer", value);

/** A text for the text formats: a text, a whole number written out, or empty. */
const textOf = (value: unknown): string =>
  value === null || value === undefined
    ? ""
    : typeof value === "string"
      ? value
      : typeof value === "number" && Number.isSafeInteger(value)
        ? String(value)
        : invalid("a text", value);

/** A date or time through app-kit, which writes the empty mark for a text it cannot read. */
const dateOf = (
  value: unknown,
  write: (text: string) => string,
  empty: string
): string => {
  if (value === null || value === undefined) return empty;
  if (typeof value !== "string") return invalid("an ISO 8601 text", value);
  const text = write(value);
  return text === empty ? invalid("a calendar day or an instant", value) : text;
};

/** A currency given to a money format, or the format's own default. */
const currencyOf = (args: readonly unknown[]): string | undefined =>
  args[0] as string | undefined;

// The unit as a receipt or a note writes it ("yalnız … Türk lirası … kuruş"): @handijitcom/tr
// spells the number and names the unit "lira"; only that unit word changes here.
const LIRA_UNIT = /(^|\s)lira(?=\s|$)/u;

/** `liraInWords`' text with its unit written "Türk lirası". */
const inLegalWords = (words: string): string =>
  words.replace(LIRA_UNIT, "$1Türk lirası");

/** A text a code is drawn from: a text, a whole number written out; empty draws nothing. */
const codeText = (value: unknown): string | null => {
  const text = textOf(value);
  return text === "" ? null : text;
};

/** A chart format: the data in, an SVG image out, sized by the values given (mm) or its own default. */
const chartFilter = (kind: ChartKind): BuiltinFilter => ({
  args: [CHART_MM, CHART_MM],
  required: 0,
  apply: (value, args, { format }) => {
    if (value === null || value === undefined) return "";
    const size = DEFAULT_SIZES[kind];
    return chartImage(
      kind,
      value,
      {
        widthMm: (args[0] as number | undefined) ?? size.widthMm,
        heightMm: (args[1] as number | undefined) ?? size.heightMm,
      },
      format
    );
  },
});

/** The formats every template knows, by name. */
const BUILTIN_FILTERS: Readonly<Record<string, BuiltinFilter>> = {
  money: {
    args: [TEXT],
    required: 0,
    apply: (value, args, { format }) =>
      format.formatMoney(scaledOf(value) as Kurus | null, currencyOf(args)),
  },
  amount: {
    args: [TEXT],
    required: 0,
    apply: (value, args, { format }) =>
      format.formatKurus(scaledOf(value) as Kurus | null, currencyOf(args)),
  },
  price: {
    args: [TEXT],
    required: 0,
    apply: (value, args, { format }) =>
      format.formatPrice(scaledOf(value) as Price4 | null, currencyOf(args)),
  },
  quantity: {
    args: [UNIT_DECIMALS, TEXT],
    required: 1,
    apply: (value, args, { format }) =>
      format.formatQuantity(
        scaledOf(value) as Qty4 | null,
        args[0] as number,
        args[1] as string | undefined
      ),
  },
  scaled: {
    args: [SCALE_ARG, SCALE_ARG, SCALE_ARG],
    required: 1,
    apply: (value, args, { format, empty }) => {
      const number = scaledOf(value);
      if (number === null) return empty;
      const [scale, minDecimals, maxDecimals] = args as (number | undefined)[];
      return format.formatScaled(number, scale as number, {
        ...(minDecimals === undefined ? {} : { minDecimals }),
        ...(maxDecimals === undefined ? {} : { maxDecimals }),
      });
    },
  },
  number: {
    args: [],
    required: 0,
    apply: (value, _args, { format, empty }) => {
      const number = scaledOf(value);
      return number === null ? empty : format.formatScaled(number, 0);
    },
  },
  rate: {
    args: [],
    required: 0,
    apply: (value, _args, { format }) =>
      format.formatRate(scaledOf(value) as Rate6 | null),
  },
  pct: {
    args: [],
    required: 0,
    apply: (value, _args, { format }) =>
      format.formatPct(scaledOf(value) as Pct2 | null),
  },
  ppm: {
    args: [],
    required: 0,
    apply: (value, _args, { format }) =>
      format.formatPpm(scaledOf(value) as Ppm | null),
  },
  day: {
    args: [],
    required: 0,
    apply: (value, _args, { format, empty }) =>
      dateOf(value, (text) => format.formatDay(text), empty),
  },
  datetime: {
    args: [],
    required: 0,
    apply: (value, _args, { format, empty }) =>
      dateOf(value, (text) => format.formatDateTime(text), empty),
  },
  words: {
    args: [],
    required: 0,
    apply: (value, _args, { empty }) => {
      const amount = scaledOf(value);
      return amount === null ? empty : inLegalWords(liraInWords(amount));
    },
  },
  upper: {
    args: [],
    required: 0,
    apply: (value) => toUpperTr(textOf(value)),
  },
  lower: {
    args: [],
    required: 0,
    apply: (value) => toLowerTr(textOf(value)),
  },
  title: {
    args: [],
    required: 0,
    apply: (value) => toTitleTr(textOf(value)),
  },
  phone: {
    args: [],
    required: 0,
    apply: (value) => {
      const text = textOf(value);
      return formatPhone(text) ?? text;
    },
  },
  iban: {
    args: [],
    required: 0,
    apply: (value) => {
      const text = textOf(value);
      return formatIban(text) ?? text;
    },
  },
  default: {
    args: [TEXT],
    required: 1,
    apply: (value, args) =>
      value === null || value === undefined || value === "" ? args[0] : value,
  },
  yesno: {
    args: [TEXT, TEXT],
    required: 0,
    apply: (value, args, { texts }) => {
      if (value === null || value === undefined) return "";
      if (typeof value !== "boolean") return invalid("true or false", value);
      return value
        ? ((args[0] as string | undefined) ?? texts.values.yes)
        : ((args[1] as string | undefined) ?? texts.values.no);
    },
  },
  image: {
    args: [],
    required: 0,
    apply: (value) => {
      if (value === null || value === undefined) return "";
      return typeof value === "string" && DATA_IMAGE.test(value)
        ? value
        : invalid("a base64 data:image URL", value);
    },
  },
  qr: {
    args: [TEXT],
    required: 0,
    apply: (value, args) => {
      const text = codeText(value);
      return text === null ? "" : qrImage(text, args[0] as string | undefined);
    },
  },
  barcode: {
    args: [],
    required: 0,
    apply: (value) => {
      const text = codeText(value);
      return text === null ? "" : barcodeImage(text);
    },
  },
  verification: {
    args: [],
    required: 0,
    apply: (value) =>
      value === null || value === undefined
        ? ""
        : typeof value === "string"
          ? formatVerificationCode(value)
          : invalid("a verification code", value),
  },
  barchart: chartFilter("bar"),
  linechart: chartFilter("line"),
  radarchart: chartFilter("radar"),
};

/** The names of the built-in formats, for an editor's list. */
const BUILTIN_FILTER_NAMES: readonly string[] = Object.freeze(
  Object.keys(BUILTIN_FILTERS)
);

/** Whether a value fits what a built-in format takes there. */
const fitsArgument = (spec: ArgumentSpec, value: unknown): boolean =>
  spec.kind === "text"
    ? typeof value === "string"
    : typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= spec.min &&
      value <= spec.max;

export type { ArgumentSpec, BuiltinFilter, FilterContext, TemplateFilter };
export { BUILTIN_FILTER_NAMES, BUILTIN_FILTERS, fitsArgument };
