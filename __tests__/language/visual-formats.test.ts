import { Buffer } from "node:buffer";

import { describe, expect, test } from "vitest";

import type { TemplateError } from "../../lib/index";
import { renderTemplate } from "../../lib/index";

const PREFIX = "data:image/svg+xml;base64,";

/** The SVG of the first `src` in an output. */
const svgIn = (output: string): string => {
  const src = /src="([^"]*)"/u.exec(output)?.[1] ?? "";
  expect(src.startsWith(PREFIX)).toBe(true);
  return Buffer.from(src.slice(PREFIX.length), "base64").toString("utf8");
};

const errorOf = (work: () => unknown): TemplateError => {
  try {
    work();
  } catch (error) {
    return error as TemplateError;
  }
  throw new Error("rendered");
};

describe("the code formats", () => {
  test("qr: a QR code of the value as an image the document carries", () => {
    const { output } = renderTemplate(
      '<img class="hd-code" src="{{code | qr}}" alt="">',
      { code: "ABCDEFGH2345" }
    );
    expect(svgIn(output)).toContain('shape-rendering="crispEdges"');
    const high = renderTemplate('<img src="{{code | qr:"H"}}">', {
      code: "ABCDEFGH2345",
    }).output;
    expect(high).not.toBe(output.replace(' class="hd-code"', ""));
  });

  test("qr and barcode of a whole number write it out; an empty value draws nothing", () => {
    expect(
      svgIn(renderTemplate('<img src="{{no | barcode}}">', { no: 1042 }).output)
    ).toContain(">1042</text>");
    for (const value of [null, ""])
      expect(
        renderTemplate("{{a | qr}}{{a | barcode}}", { a: value }).output
      ).toBe("");
  });

  test("a value a code cannot hold, or an unknown error correction, is the field's invalid-value", () => {
    expect(
      errorOf(() => renderTemplate("{{a | barcode}}", { a: "Çağ" }))
    ).toMatchObject({ code: "invalid-value", subject: "a | barcode" });
    expect(
      errorOf(() => renderTemplate('{{a | qr:"X"}}', { a: "x" }))
    ).toMatchObject({ code: "invalid-value", subject: "a | qr" });
    expect(
      errorOf(() => renderTemplate("{{a | qr}}", { a: { b: 1 } }))
    ).toMatchObject({ code: "invalid-value" });
    expect(
      errorOf(() => renderTemplate("{{a | qr:1}}", { a: "x" }))
    ).toMatchObject({ code: "invalid-argument" });
  });

  test("verification: a verification code in groups of four", () => {
    expect(
      renderTemplate("Doğrulama kodu: {{c | verification}}", {
        c: "ABCDEFGH2345",
      }).output
    ).toBe("Doğrulama kodu: ABCD-EFGH-2345");
    expect(renderTemplate("{{c | verification}}", { c: null }).output).toBe("");
    for (const c of ["ABC", 123])
      expect(
        errorOf(() => renderTemplate("{{c | verification}}", { c }))
      ).toMatchObject({ code: "invalid-value", subject: "c | verification" });
  });
});

describe("the chart formats", () => {
  const card = {
    skills: {
      labels: ["Okuma", "Yazma", "Dinleme"],
      series: [
        { name: "Bu dönem", values: [8550, 7000, 9000] },
        { name: "Geçen dönem", values: [7000, 6000, 8000] },
      ],
      scale: 2,
      max: 10000,
    },
  };

  test("barchart, linechart and radarchart draw the data at their default sizes", () => {
    for (const [format, size] of [
      ["barchart", 'width="160mm" height="70mm"'],
      ["linechart", 'width="160mm" height="70mm"'],
      ["radarchart", 'width="90mm" height="90mm"'],
    ] as const) {
      const svg = svgIn(
        renderTemplate(
          `<img class="hd-chart" src="{{skills | ${format}}}">`,
          card
        ).output
      );
      expect(svg).toContain(size);
      expect(svg).toContain(">Geçen dönem</text>");
    }
  });

  test("a size in millimetres, the width and the height", () => {
    expect(
      svgIn(
        renderTemplate('<img src="{{skills | barchart:120:50}}">', card).output
      )
    ).toContain('width="120mm" height="50mm"');
    expect(
      svgIn(
        renderTemplate('<img src="{{skills | radarchart:60}}">', card).output
      )
    ).toContain('width="60mm" height="90mm"');
  });

  test("a size out of 20–400 mm is a mistake in the template", () => {
    for (const args of ["10", "401", "120:5", '"a"', "1:2:3"])
      expect(
        errorOf(() => renderTemplate(`{{skills | barchart:${args}}}`, card))
      ).toMatchObject({ code: "invalid-argument" });
  });

  test("data it cannot draw is the field's invalid-value; no data draws nothing", () => {
    expect(
      errorOf(() =>
        renderTemplate("{{s | radarchart}}", {
          s: { labels: ["a", "b"], series: [{ values: [1, 2] }] },
        })
      )
    ).toMatchObject({ code: "invalid-value", subject: "s | radarchart" });
    expect(renderTemplate("{{s | linechart}}", { s: null }).output).toBe("");
  });

  test("the image goes into a text-mode template as it is", () => {
    expect(
      renderTemplate("{{skills | barchart}}", card, { mode: "text" }).output
    ).toMatch(/^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/u);
  });
});
