import { PAPERS, pageStyle } from "@handijitcom/document-theme";
import type { PaperName } from "@handijitcom/document-theme";
import { describe, expect, test } from "vitest";

import type { DocumentOptions } from "../../lib/index";
import { createDocument } from "../../lib/index";

/** A stand-in for `readDocumentCss()`: the theme's stylesheet is the caller's to read. */
const THEME = ".hd-doc{color:black}";
const base = { title: "x", stylesheet: THEME };

describe("createDocument", () => {
  test("should wrap the body in an A4 document with the theme's page, classes and stylesheet", () => {
    const document = createDocument("<p>Merhaba</p>", {
      title: "Teklif",
      stylesheet: THEME,
    });
    expect(document.widthMm).toBe(210);
    expect(document.heightMm).toBe(297);
    expect(document.html).toBe(
      [
        '<!doctype html><html lang="tr"><head><meta charset="utf-8">',
        `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">`,
        `<title>Teklif</title><style>${THEME}${pageStyle("A4")}</style></head>`,
        '<body class="hd-doc hd-doc--a4"><p>Merhaba</p></body></html>',
      ].join("")
    );
  });

  test.each(Object.keys(PAPERS) as PaperName[])(
    "%s should take the theme's size, page rule and classes",
    (paper) => {
      const { html, widthMm, heightMm } = createDocument("", {
        ...base,
        paper,
      });
      const spec = PAPERS[paper];
      expect([widthMm, heightMm]).toEqual([
        spec.widthMm,
        // A receipt is as long as its content, never the theme's nominal 297.
        spec.kind === "roll" ? "content" : spec.heightMm,
      ]);
      expect(html).toContain(pageStyle(paper));
      expect(html).toContain(`<body class="${spec.className}">`);
    }
  );

  test("a roll should take its length, a sheet its page numbers and running head", () => {
    const roll = createDocument("", {
      ...base,
      paper: "receipt-80",
      lengthMm: 120.5,
    });
    expect(roll.heightMm).toBe(120.5);
    expect(roll.html).toContain(pageStyle("receipt-80", { lengthMm: 120.5 }));
    const sheet = createDocument("", {
      ...base,
      pageNumbers: true,
      runningHead: "ÖOS2026000184",
    });
    expect(sheet.html).toContain(
      pageStyle("A4", { pageNumbers: true, runningHead: "ÖOS2026000184" })
    );
  });

  test("a template's margins should go to the theme's page rule, all at once or side by side", () => {
    expect(createDocument("", { ...base, margin: 20 }).html).toContain(
      pageStyle("A4", { margins: 20 })
    );
    expect(
      createDocument("", {
        ...base,
        paper: "A5",
        margin: { top: 45, left: 0 },
      }).html
    ).toContain("@page{size:148mm 210mm;margin:45mm 10mm 8mm 0mm;");
  });

  test("the title and the language should be escaped, the body written as it is", () => {
    const { html } = createDocument("<b>x</b>", {
      ...base,
      title: "A & B <script>",
      lang: "en-GB",
    });
    expect(html).toContain('<html lang="en-GB">');
    expect(html).toContain("<title>A &amp; B &lt;script&gt;</title>");
    expect(html).toContain('"><b>x</b></body>');
  });

  test("a template's own CSS should come last; no stylesheet can close the style element", () => {
    const { html } = createDocument("", {
      title: "x",
      stylesheet: '.a{content:"</style>"}',
      css: '.x{color:red}.y::after{content:"</style><script>alert(1)</script>"}',
    });
    expect(html).toContain(
      '.x{color:red}.y::after{content:"<\\/style><script>alert(1)<\\/script>"}</style>'
    );
    expect(html).toContain('.a{content:"<\\/style>"}');
    expect(html.match(/<\/style>/g)).toHaveLength(1);
    expect(html.match(/<\/STYLE/gi)).toHaveLength(1);
  });

  test.each<[string, unknown, DocumentOptions | unknown, string]>([
    [
      "a body that is not a string",
      1,
      base,
      "createDocument: expected the body as a string of HTML",
    ],
    [
      "no options",
      "",
      undefined,
      "createDocument: options with a title and the stylesheet are required",
    ],
    [
      "null options",
      "",
      null,
      "createDocument: options with a title and the stylesheet are required",
    ],
    [
      "no title",
      "",
      { stylesheet: "" },
      "createDocument: title must be a string",
    ],
    [
      "no stylesheet",
      "",
      { title: "x" },
      "createDocument: stylesheet must be the document stylesheet",
    ],
    [
      "a CSS that is not a string",
      "",
      { ...base, css: 1 },
      "createDocument: css must be a string",
    ],
    [
      "a running head that is not text",
      "",
      { ...base, runningHead: 1 },
      "pageStyle: runningHead must be a string",
    ],
  ])("%s should be a TypeError", (_name, body, options, message) => {
    expect(() =>
      createDocument(body as string, options as DocumentOptions)
    ).toThrow(TypeError);
    expect(() =>
      createDocument(body as string, options as DocumentOptions)
    ).toThrow(message);
  });

  test.each<[string, Partial<DocumentOptions>, string]>([
    [
      "an unknown paper",
      { paper: "Letter" as "A4" },
      'createDocument: unknown paper "Letter"',
    ],
    [
      "a prototype name as a paper",
      { paper: "toString" as "A4" },
      'createDocument: unknown paper "toString"',
    ],
    [
      "a page size of the program's own",
      { paper: { widthMm: 80, heightMm: 100 } as unknown as "A4" },
      "createDocument: unknown paper",
    ],
    [
      "a length for a sheet",
      { paper: "A4", lengthMm: 100 },
      "lengthMm is the length of a receipt roll; A4 has its own",
    ],
    [
      "a zero length",
      { paper: "receipt-58", lengthMm: 0 },
      "lengthMm must be a length in millimetres up to 5000, received 0",
    ],
    [
      "page numbers on a roll",
      { paper: "receipt-80", pageNumbers: true },
      "pageStyle",
    ],
    [
      "a language that is not a tag",
      { lang: 'tr" onload="x' },
      "createDocument: lang must be a language tag",
    ],
    [
      "a language of another kind",
      { lang: 1 as unknown as string },
      "received 1",
    ],
  ])("%s should be a RangeError", (_name, options, message) => {
    expect(() => createDocument("", { ...base, ...options })).toThrow(
      RangeError
    );
    expect(() => createDocument("", { ...base, ...options })).toThrow(message);
  });
});
