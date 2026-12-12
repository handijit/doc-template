import { Buffer } from "node:buffer";

import { createFormat } from "@handijitcom/app-kit";
import { fonts, scales } from "@handijitcom/ui/design";
import { describe, expect, test } from "vitest";

import {
  axisOf,
  chartImage,
  chartSvg,
  DEFAULT_SIZES,
  niceStep,
} from "../../lib/shared/graphics/chart";
import { barcodeImage, qrImage } from "../../lib/shared/graphics/codes";
import { base64, svgDataUrl } from "../../lib/shared/graphics/svg-image";

const format = createFormat({ timeZone: "Europe/Istanbul" });
const PREFIX = "data:image/svg+xml;base64,";

/** The SVG inside a data: URL. */
const svgOf = (url: string): string => {
  expect(url.startsWith(PREFIX)).toBe(true);
  return Buffer.from(url.slice(PREFIX.length), "base64").toString("utf8");
};

const SKILLS = {
  labels: ["Okuma", "Yazma", "Dinleme", "Konuşma"],
  series: [
    { name: "Bu dönem", values: [8550, 7000, 9000, 6525] },
    { name: "Geçen dönem", values: [7000, 6000, null, 6000] },
  ],
  scale: 2,
  max: 10000,
};

describe("the image a drawing becomes", () => {
  test("base64 of the UTF-8 bytes, padded, for any text", () => {
    for (const text of [
      "",
      "a",
      "ab",
      "abc",
      "Çalışma ğüşiöç İI",
      "→ € 漢字",
      "emoji 😀 and more",
    ])
      expect(base64(text)).toBe(Buffer.from(text, "utf8").toString("base64"));
  });

  test("an SVG as the data: URL an <img> takes", () => {
    expect(svgDataUrl("<svg/>")).toBe(`${PREFIX}PHN2Zy8+`);
  });
});

describe("the codes", () => {
  test("a QR code: print's symbol, error correction M unless given", () => {
    const svg = svgOf(qrImage("ABCDEFGH2345"));
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/u);
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svgOf(qrImage("ABCDEFGH2345", "H"))).not.toBe(svg);
    expect(() => qrImage("x", "X")).toThrow(RangeError);
  });

  test("a Code 128 barcode with its text", () => {
    const svg = svgOf(barcodeImage("K-000123"));
    expect(svg).toContain(">K-000123</text>");
    expect(() => barcodeImage("Çağ")).toThrow(/ASCII/u);
  });
});

describe("the axis", () => {
  test("a grid step of 1, 2 or 5 times a power of ten, never below one stored unit", () => {
    expect(niceStep(0.3)).toBe(1);
    expect(niceStep(1)).toBe(1);
    expect(niceStep(1.5)).toBe(2);
    expect(niceStep(3)).toBe(5);
    expect(niceStep(7)).toBe(10);
    expect(niceStep(10)).toBe(10);
    expect(niceStep(2500)).toBe(5000);
    expect(niceStep(1200)).toBe(2000);
  });

  test("its ends: from zero (or the lowest value below it) to the highest, rounded to the step", () => {
    expect(axisOf([30, 70], null, null)).toEqual({
      low: 0,
      high: 80,
      ticks: [0, 20, 40, 60, 80],
    });
    expect(axisOf([-15, 40], null, null)).toEqual({
      low: -20,
      high: 40,
      ticks: [-20, 0, 20, 40],
    });
    // No value: one unit, so the chart still has an axis.
    expect(axisOf([], null, null)).toEqual({ low: 0, high: 1, ticks: [0, 1] });
    expect(axisOf([0, 0], null, null)).toEqual({
      low: 0,
      high: 1,
      ticks: [0, 1],
    });
  });

  test("ends the data gives are kept as they are, the grid within them", () => {
    expect(axisOf([8550], 0, 10000)).toEqual({
      low: 0,
      high: 10000,
      ticks: [0, 5000, 10000],
    });
    expect(axisOf([5], 3, null)).toEqual({ low: 3, high: 5, ticks: [3, 4, 5] });
    // A high end the values do not reach above the given low one.
    expect(axisOf([1], 10, null)).toEqual({
      low: 10,
      high: 11,
      ticks: [10, 11],
    });
    expect(axisOf([50], null, 7)).toEqual({
      low: 0,
      high: 7,
      ticks: [0, 2, 4, 6],
    });
  });
});

describe("the charts", () => {
  test("a bar chart: a bar per value, the axis in the company's format, a legend for named series", () => {
    const svg = chartSvg("bar", SKILLS, DEFAULT_SIZES.bar, format);
    expect(svg).toMatch(
      /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="160mm" height="70mm" viewBox="0 0 160 70"/u
    );
    // Seven values (one is null), seven bars, and two legend swatches.
    expect(svg.match(/<rect x=/gu)).toHaveLength(7 + 2);
    expect(svg).toContain(">Okuma</text>");
    expect(svg).toContain(">Bu dönem</text>");
    expect(svg).toContain(">Geçen dönem</text>");
    // The axis writes 100 for 10000 at scale 2, with no decimals it does not need.
    expect(svg).toContain(">100</text>");
    expect(svg).toContain(">50</text>");
    // Values over bars wide enough to hold them.
    expect(svg).toContain(">85,5</text>");
  });

  test("bars below zero hang from the zero line; narrow bars carry no value", () => {
    const svg = chartSvg(
      "bar",
      {
        labels: Array.from({ length: 30 }, (_, index) => `G${String(index)}`),
        series: [
          {
            values: Array.from({ length: 30 }, (_, index) =>
              index % 2 === 0 ? -index : index
            ),
          },
        ],
      },
      { widthMm: 100, heightMm: 50 },
      format
    );
    expect(svg).not.toContain('font-size="2.2"');
    expect(svg).toContain(">-20</text>");
    // No name, no legend.
    expect(svg.match(/<rect x=/gu)).toHaveLength(30);

    const wide = chartSvg(
      "bar",
      { labels: ["A", "B"], series: [{ values: [-5, 5] }] },
      { widthMm: 100, heightMm: 50 },
      format
    );
    expect(wide).toContain('font-size="2.2">-5</text>');
    expect(wide).toContain('font-size="2.2">5</text>');
  });

  test("a line chart: a point per value, a gap where a value is missing, dashes per series", () => {
    const svg = chartSvg(
      "line",
      {
        labels: ["1", "2", "3", "4", "5"],
        series: [
          { name: "Net", values: [40, 55, null, 62, 70] },
          { name: "Sınıf", values: [45, null, null, null, 50] },
        ],
      },
      DEFAULT_SIZES.line,
      format
    );
    expect(svg.match(/<circle /gu)).toHaveLength(6);
    // Two runs of the first series; the second has two lonely points, no line.
    expect(svg.match(/<polyline /gu)).toHaveLength(2);
    expect(svg).toContain('stroke-dasharray="1.6 0.8"');
    expect(
      svg.match(
        new RegExp(
          `<line x1="[\\d.]+" y1="[\\d.]+" x2="[\\d.]+" y2="[\\d.]+" stroke="${scales.ink[500]}"`,
          "gu"
        )
      )
    ).toHaveLength(1);
  });

  test("a radar: an axis per skill, rings at the grid, a polygon per series, a missing value at the centre", () => {
    const svg = chartSvg("radar", SKILLS, DEFAULT_SIZES.radar, format);
    expect(svg).toMatch(/width="90mm" height="90mm"/u);
    // Two rings (5000, 10000) and two series.
    expect(svg.match(/<polygon /gu)).toHaveLength(4);
    expect(svg).toContain('fill-opacity="0.18"');
    for (const skill of SKILLS.labels)
      expect(svg).toContain(`>${skill}</text>`);
    expect(svg).toContain('text-anchor="start">Yazma</text>');
    expect(svg).toContain('text-anchor="end">Konuşma</text>');
    expect(svg).toContain('text-anchor="middle">Okuma</text>');
  });

  test("a radar without a given low end starts at zero; values outside the axis are drawn at its edge", () => {
    const svg = chartSvg(
      "radar",
      {
        labels: ["A", "B", "C"],
        series: [{ values: [-5, 50, 200] }],
        max: 100,
      },
      { widthMm: 60, heightMm: 60 },
      format
    );
    expect(svg).toContain(">100</text>");
    expect(svg).not.toContain(">-5</text>");
  });

  test("labels too long for their slot are cut with an ellipsis; a text is escaped for XML", () => {
    const svg = chartSvg(
      "bar",
      {
        labels: ["Matematik ve Geometri Birlikte", "<b>&"],
        series: [{ name: "A & B", values: [1, 2] }],
      },
      { widthMm: 40, heightMm: 40 },
      format
    );
    expect(svg).toMatch(/>Matematik…<\/text>/u);
    expect(svg).toContain(">&lt;b&gt;&amp;</text>");
    expect(svg).toContain(">A &amp; B</text>");
  });

  test("the image is the SVG as a data: URL", () => {
    expect(svgOf(chartImage("bar", SKILLS, DEFAULT_SIZES.bar, format))).toBe(
      chartSvg("bar", SKILLS, DEFAULT_SIZES.bar, format)
    );
  });

  test("data it cannot draw is refused", () => {
    const refuse = (kind: "bar" | "line" | "radar", value: unknown) =>
      expect(() => chartSvg(kind, value, DEFAULT_SIZES.bar, format)).toThrow(
        TypeError
      );
    const one = { values: [1] };
    refuse("bar", null);
    refuse("bar", [1, 2]);
    refuse("bar", { labels: [], series: [one] });
    refuse("bar", { labels: [1], series: [one] });
    refuse("bar", {
      labels: Array.from({ length: 61 }, () => "x"),
      series: [one],
    });
    refuse("radar", { labels: ["a", "b"], series: [{ values: [1, 2] }] });
    refuse("bar", { labels: ["a"], series: [] });
    refuse("bar", { labels: ["a"], series: "x" });
    refuse("bar", {
      labels: ["a"],
      series: Array.from({ length: 7 }, () => one),
    });
    refuse("bar", { labels: ["a"], series: [[1]] });
    refuse("bar", { labels: ["a"], series: [{ name: 3, values: [1] }] });
    refuse("bar", { labels: ["a"], series: [{ values: [1, 2] }] });
    refuse("bar", { labels: ["a"], series: [{ values: [1.5] }] });
    refuse("bar", { labels: ["a"], series: [{ values: "1" }] });
    refuse("bar", { labels: ["a"], series: [one], scale: 7 });
    refuse("bar", { labels: ["a"], series: [one], scale: -1 });
    refuse("bar", { labels: ["a"], series: [one], scale: 1.5 });
    refuse("bar", { labels: ["a"], series: [one], min: 0.5 });
    refuse("bar", { labels: ["a"], series: [one], max: "9" });
    refuse("bar", { labels: ["a"], series: [one], min: 5, max: 5 });
  });

  test("a series with a null name is unnamed", () => {
    const svg = chartSvg(
      "line",
      { labels: ["a", "b"], series: [{ name: null, values: [1, 2] }] },
      DEFAULT_SIZES.line,
      format
    );
    expect(svg).not.toContain('<line x1="2"');
  });
});

describe("a line that ends in a gap", () => {
  test("the run before the gap is drawn, the gap leaves nothing", () => {
    const svg = chartSvg(
      "line",
      { labels: ["1", "2", "3"], series: [{ values: [10, 20, null] }] },
      DEFAULT_SIZES.line,
      format
    );
    expect(svg.match(/<circle /gu)).toHaveLength(2);
    expect(svg.match(/<polyline /gu)).toHaveLength(1);
  });
});

describe("the theme's look", () => {
  test("a chart should take the theme's body face and its ink scale, no colour of its own", () => {
    const svg = chartSvg(
      "bar",
      { labels: ["a"], series: [{ values: [1] }] },
      DEFAULT_SIZES.bar,
      format
    );
    expect(svg).toContain(
      `font-family="${fonts.body.replaceAll('"', "&quot;")}"`
    );
    const colours = new Set(svg.match(/#[0-9a-f]{6}/gu));
    const ink = new Set(Object.values(scales.ink));
    expect([...colours].every((colour) => ink.has(colour))).toBe(true);
    expect(colours.has(scales.ink[950])).toBe(true);
  });
});
