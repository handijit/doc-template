import type { Format } from "@handijitcom/app-kit";
import { fonts, scales } from "@handijitcom/ui/design";

import { escapeHtml } from "../escape/escape-html";
import { isContainer } from "../language/resolve";
import { svgDataUrl } from "./svg-image";

// The charts a report card, a progress report or a statement draws inside its own template
// (a bar per skill, a spider web of the four language skills against last term, a line of a
// student's net scores): an SVG the document carries as an image. Drawn for paper, in black
// and greys that a laser printer keeps apart, with dash patterns and a legend so no series
// depends on colour. Values are the data contract's whole numbers at a scale (a Pct2 score is
// 8550 for 85,5); the axis writes them through the company's formatters.

/** The charts the template language draws. */
type ChartKind = "bar" | "line" | "radar";

/** One series: a name for the legend and a value per label (`null`: no value there). */
type ChartSeries = {
  /** The legend's word for it ("Bu dönem", "Geçen dönem"); none for a chart of one series. */
  name?: string | null;
  /** One value per label, in the labels' order: whole numbers at the chart's scale, or `null`. */
  values: readonly (number | null)[];
};

/** What a chart format takes: the labels, the series and how to read the values. */
type ChartData = {
  /** The categories (bars), the points (a line) or the axes (a radar, at least three). */
  labels: readonly string[];
  /** One to six series, each with one value per label. */
  series: readonly ChartSeries[];
  /** The decimals the stored whole numbers carry (0–6; a Pct2 is 2). Default 0. */
  scale?: number;
  /** The axis's low end at the same scale; default 0, or the lowest value below it. */
  min?: number | null;
  /** The axis's high end at the same scale (a score out of 100: 10000 at scale 2); default from the data. */
  max?: number | null;
};

/** A chart's size on the page, in millimetres. */
type ChartSize = { widthMm: number; heightMm: number };

const MAX_LABELS = 60;
const MAX_SERIES = 6;
const MAX_SCALE = 6;
const FONT = 2.6;
const SMALL = 2.2;
/** A character's width at `FONT`, near enough for laying out labels. */
const CHAR = 1.45;
const LEGEND = 5;
// The theme's ink scale (`@handijitcom/ui/design`): an <img> carries no CSS variables, so the
// chart takes the token values themselves. Six greys a laser printer keeps apart, darkest first.
const { ink } = scales;
const STROKES = [
  ink[950],
  ink[500],
  ink[300],
  ink[800],
  ink[400],
  ink[200],
] as const;
const INK = ink[950];
const GRID = ink[300];
const SPOKE = ink[400];
const PAPER = ink[0];
const DASHES = ["", "1.6 0.8", "0.5 0.6", "2.4 0.8 0.5 0.8", "1 1", "3 1"];
// The theme's body face; an image loads no font, so the stack's system faces stand in.
const FAMILY = escapeHtml(fonts.body);

/** The size each chart takes when the template gives none. */
const DEFAULT_SIZES: Readonly<Record<ChartKind, ChartSize>> = {
  bar: { widthMm: 160, heightMm: 70 },
  line: { widthMm: 160, heightMm: 70 },
  radar: { widthMm: 90, heightMm: 90 },
};

// The format's checks throw; the renderer turns any of them into the template's `invalid-value`
// at the tag, so the message here is for a debugger only.
const bad = (what: string): never => {
  throw new TypeError(`chart: ${what}`);
};

const isWhole = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value);

/** The chart data, checked. */
type CheckedChart = {
  labels: readonly string[];
  series: readonly { name: string; values: readonly (number | null)[] }[];
  scale: number;
  min: number | null;
  max: number | null;
};

/** The chart data, checked: the shape above, every value a safe integer or `null`. */
const checkChart = (kind: ChartKind, value: unknown): CheckedChart => {
  if (!isContainer(value) || Array.isArray(value))
    return bad("expected { labels, series }");
  const { labels, series, scale = 0, min = null, max = null } = value;
  if (
    !Array.isArray(labels) ||
    labels.length === 0 ||
    labels.length > MAX_LABELS ||
    !labels.every((label) => typeof label === "string")
  )
    return bad(`labels: 1 to ${String(MAX_LABELS)} texts`);
  if (kind === "radar" && labels.length < 3)
    return bad("a radar needs at least three axes");
  if (
    !Array.isArray(series) ||
    series.length === 0 ||
    series.length > MAX_SERIES
  )
    return bad(`series: 1 to ${String(MAX_SERIES)}`);
  const checked = series.map((each: unknown) => {
    if (!isContainer(each) || Array.isArray(each)) return bad("a series");
    const { name = null, values } = each;
    if (name !== null && typeof name !== "string") return bad("a series' name");
    if (
      !Array.isArray(values) ||
      values.length !== labels.length ||
      !values.every((one) => one === null || isWhole(one))
    )
      return bad("a series' values: one whole number or null per label");
    return { name: name ?? "", values: values as (number | null)[] };
  });
  if (!isWhole(scale) || scale < 0 || scale > MAX_SCALE)
    return bad(`scale: 0 to ${String(MAX_SCALE)}`);
  if ((min !== null && !isWhole(min)) || (max !== null && !isWhole(max)))
    return bad("min and max: whole numbers");
  if (min !== null && max !== null && max <= min)
    return bad("max must be above min");
  return {
    labels: labels as string[],
    series: checked,
    scale,
    min: min as number | null,
    max: max as number | null,
  };
};

/** A coordinate with at most two decimals. */
const fmt = (value: number): string => String(Math.round(value * 100) / 100);

/** The step of the axis's grid: 1, 2 or 5 times a power of ten, in stored units, at least 1. */
const niceStep = (raw: number): number => {
  if (raw <= 1) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  return (
    (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power
  );
};

/** The axis: its ends and the values its grid lines stand at. */
const axisOf = (
  values: readonly number[],
  min: number | null,
  max: number | null
): { low: number; high: number; ticks: number[] } => {
  const dataLow = values.length === 0 ? 0 : Math.min(...values);
  const dataHigh = values.length === 0 ? 0 : Math.max(...values);
  // A given end is kept; the other one leaves room below or above it.
  let low = min ?? Math.min(0, dataLow, max === null ? 0 : max - 1);
  let high = max ?? Math.max(dataHigh, low + 1);
  const step = niceStep((high - low) / 4);
  if (min === null) low = Math.floor(low / step) * step;
  if (max === null) high = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let tick = Math.ceil(low / step) * step; tick <= high; tick += step)
    ticks.push(tick);
  return { low, high, ticks };
};

/** A label cut to the characters a width holds. */
const fit = (label: string, width: number): string => {
  const chars = [...label];
  const room = Math.max(1, Math.floor(width / CHAR));
  return chars.length <= room
    ? label
    : `${chars
        .slice(0, Math.max(1, room - 1))
        .join("")
        .trimEnd()}…`;
};

const text = (
  x: number,
  y: number,
  content: string,
  anchor: "start" | "middle" | "end",
  size = FONT
): string =>
  `<text x="${fmt(x)}" y="${fmt(y)}" text-anchor="${anchor}"${size === FONT ? "" : ` font-size="${String(size)}"`}>${escapeHtml(content)}</text>`;

const dash = (index: number): string => {
  const pattern = DASHES[index] as string;
  return pattern === "" ? "" : ` stroke-dasharray="${pattern}"`;
};

/** The legend along the bottom: a swatch and the name of each series. */
const legendOf = (
  kind: ChartKind,
  names: readonly string[],
  width: number,
  height: number
): string => {
  const slot = width / names.length;
  const y = height - LEGEND / 2;
  return names
    .map((name, index) => {
      const x = slot * index + 2;
      const stroke = STROKES[index] as string;
      const swatch =
        kind === "bar"
          ? `<rect x="${fmt(x)}" y="${fmt(y - 1.4)}" width="2.8" height="2.8" fill="${stroke}" stroke="${INK}" stroke-width="0.15"/>`
          : `<line x1="${fmt(x)}" y1="${fmt(y)}" x2="${fmt(x + 4)}" y2="${fmt(y)}" stroke="${stroke}" stroke-width="0.5"${dash(index)}/>`;
      const at = x + (kind === "bar" ? 4 : 5.2);
      return `${swatch}${text(at, y + 0.9, fit(name, slot - (at - x) - 1), "start")}`;
    })
    .join("");
};

/** A bar or line chart: the value axis on the left, a slot per label along the bottom. */
const drawCartesian = (
  kind: "bar" | "line",
  data: CheckedChart,
  { widthMm, heightMm }: ChartSize,
  format: Format,
  legend: boolean
): string => {
  const { labels, series, scale } = data;
  const all = series.flatMap((each) =>
    each.values.filter((one): one is number => one !== null)
  );
  const { low, high, ticks } = axisOf(all, data.min, data.max);
  const tickText = (tick: number): string =>
    format.formatScaled(tick, scale, { minDecimals: 0 });
  const widest = Math.max(...ticks.map((tick) => tickText(tick).length));
  const left = 2 + widest * CHAR;
  const top = 3;
  const right = 3;
  const bottom = 6 + (legend ? LEGEND : 0);
  const plotWidth = Math.max(1, widthMm - left - right);
  const plotHeight = Math.max(1, heightMm - top - bottom);
  const clamp = (value: number): number => Math.min(high, Math.max(low, value));
  const y = (value: number): number =>
    top + (plotHeight * (high - clamp(value))) / (high - low);
  const slot = plotWidth / labels.length;
  const parts: string[] = [];
  for (const tick of ticks) {
    parts.push(
      `<line x1="${fmt(left)}" y1="${fmt(y(tick))}" x2="${fmt(left + plotWidth)}" y2="${fmt(y(tick))}" stroke="${GRID}" stroke-width="0.15"/>`,
      text(left - 1, y(tick) + 0.9, tickText(tick), "end")
    );
  }
  const base = y(0);
  parts.push(
    `<line x1="${fmt(left)}" y1="${fmt(base)}" x2="${fmt(left + plotWidth)}" y2="${fmt(base)}" stroke="${INK}" stroke-width="0.25"/>`
  );
  labels.forEach((label, index) => {
    parts.push(
      text(
        left + slot * (index + 0.5),
        top + plotHeight + 4,
        fit(label, slot),
        "middle"
      )
    );
  });
  if (kind === "bar") {
    const group = slot * 0.7;
    const bar = group / series.length;
    series.forEach((each, s) => {
      each.values.forEach((value, index) => {
        if (value === null) return;
        const x = left + slot * index + (slot - group) / 2 + bar * s;
        const end = y(value);
        parts.push(
          `<rect x="${fmt(x)}" y="${fmt(Math.min(end, base))}" width="${fmt(bar)}" height="${fmt(Math.abs(end - base))}" fill="${STROKES[s] as string}" stroke="${INK}" stroke-width="0.15"/>`
        );
        if (bar >= 4)
          parts.push(
            text(
              x + bar / 2,
              value >= 0 ? end - 0.8 : end + 2.4,
              format.formatScaled(value, scale, { minDecimals: 0 }),
              "middle",
              SMALL
            )
          );
      });
    });
  } else {
    series.forEach((each, s) => {
      const stroke = STROKES[s] as string;
      // A gap (`null`) breaks the line; each run is its own polyline.
      let run: string[] = [];
      const runs: string[][] = [];
      each.values.forEach((value, index) => {
        if (value === null) {
          if (run.length > 0) runs.push(run);
          run = [];
          return;
        }
        const x = left + slot * (index + 0.5);
        run.push(`${fmt(x)},${fmt(y(value))}`);
        parts.push(
          `<circle cx="${fmt(x)}" cy="${fmt(y(value))}" r="0.8" fill="${stroke}" stroke="${INK}" stroke-width="0.15"/>`
        );
      });
      if (run.length > 0) runs.push(run);
      for (const points of runs)
        if (points.length > 1)
          parts.push(
            `<polyline points="${points.join(" ")}" fill="none" stroke="${stroke}" stroke-width="0.5"${dash(s)}/>`
          );
    });
  }
  return parts.join("");
};

/** A radar (spider web): an axis per label, a ring per grid step, a polygon per series. */
const drawRadar = (
  data: CheckedChart,
  { widthMm, heightMm }: ChartSize,
  format: Format,
  legend: boolean
): string => {
  const { labels, series, scale } = data;
  const all = series.flatMap((each) =>
    each.values.filter((one): one is number => one !== null)
  );
  const { low, high, ticks } = axisOf(all, data.min ?? 0, data.max);
  const room = heightMm - (legend ? LEGEND : 0);
  const radius = Math.max(1, Math.min(widthMm, room) / 2 - 7);
  const cx = widthMm / 2;
  const cy = room / 2;
  const angle = (index: number): number =>
    -Math.PI / 2 + (2 * Math.PI * index) / labels.length;
  const point = (index: number, value: number): string => {
    const r =
      (radius * (Math.min(high, Math.max(low, value)) - low)) / (high - low);
    return `${fmt(cx + r * Math.cos(angle(index)))},${fmt(cy + r * Math.sin(angle(index)))}`;
  };
  const parts: string[] = [];
  for (const tick of ticks) {
    if (tick === low) continue;
    parts.push(
      `<polygon points="${labels.map((_, index) => point(index, tick)).join(" ")}" fill="none" stroke="${GRID}" stroke-width="0.15"/>`,
      text(
        cx + 0.6,
        cy - (radius * (tick - low)) / (high - low) - 0.4,
        format.formatScaled(tick, scale, { minDecimals: 0 }),
        "start",
        SMALL
      )
    );
  }
  labels.forEach((label, index) => {
    const cos = Math.cos(angle(index));
    const sin = Math.sin(angle(index));
    parts.push(
      `<line x1="${fmt(cx)}" y1="${fmt(cy)}" x2="${fmt(cx + radius * cos)}" y2="${fmt(cy + radius * sin)}" stroke="${SPOKE}" stroke-width="0.15"/>`
    );
    const anchor = cos > 0.1 ? "start" : cos < -0.1 ? "end" : "middle";
    parts.push(
      text(
        cx + (radius + 1.5) * cos,
        cy + (radius + 1.5) * sin + 0.9 + sin * 1.2,
        fit(label, widthMm / 2 - 2),
        anchor
      )
    );
  });
  series.forEach((each, s) => {
    const stroke = STROKES[s] as string;
    parts.push(
      `<polygon points="${each.values.map((value, index) => point(index, value ?? low)).join(" ")}" fill="${stroke}" fill-opacity="0.18" stroke="${stroke}" stroke-width="0.5"${dash(s)}/>`
    );
  });
  return parts.join("");
};

/** The chart as a standalone SVG document, sized in millimetres. */
const chartSvg = (
  kind: ChartKind,
  value: unknown,
  size: ChartSize,
  format: Format
): string => {
  const data = checkChart(kind, value);
  const names = data.series.map((each) => each.name);
  const legend = names.some((name) => name !== "");
  const body =
    kind === "radar"
      ? drawRadar(data, size, format, legend)
      : drawCartesian(kind, data, size, format, legend);
  const { widthMm, heightMm } = size;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(widthMm)}mm" height="${fmt(heightMm)}mm" viewBox="0 0 ${fmt(widthMm)} ${fmt(heightMm)}" font-family="${FAMILY}" font-size="${String(FONT)}">`,
    `<rect width="100%" height="100%" fill="${PAPER}"/>`,
    body,
    legend ? legendOf(kind, names, widthMm, heightMm) : "",
    "</svg>",
  ].join("");
};

/** The chart as the `data:` URL an <img src> takes. */
const chartImage = (
  kind: ChartKind,
  value: unknown,
  size: ChartSize,
  format: Format
): string => svgDataUrl(chartSvg(kind, value, size, format));

export type { ChartData, ChartKind, ChartSeries, ChartSize };
export { axisOf, chartImage, chartSvg, DEFAULT_SIZES, niceStep };
