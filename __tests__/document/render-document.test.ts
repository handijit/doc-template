import { describe, expect, test } from "vitest";

import {
  compileTemplate,
  createDocument,
  renderDocument,
  TemplateError,
} from "../../lib/index";

/** A stand-in for the theme stylesheet `readDocumentCss()` reads. */
const CSS = ".hd-doc{}";

describe("renderDocument", () => {
  test("should render a source and lay it out, with the missing fields", () => {
    const document = renderDocument(
      "<h1>{{title}}</h1><p>{{body}}</p>",
      { title: "Sözleşme <1>" },
      { title: "Sözleşme", stylesheet: CSS, paper: "A5" }
    );
    expect(document).toEqual({
      ...createDocument("<h1>Sözleşme &lt;1&gt;</h1><p></p>", {
        title: "Sözleşme",
        stylesheet: CSS,
        paper: "A5",
      }),
      missing: ["body"],
    });
  });

  test("should take a template compiled once, and the render's options", () => {
    const template = compileTemplate("{{a}}|{{b | money}}");
    expect(
      renderDocument(
        template,
        { b: 100 },
        {
          title: "x",
          stylesheet: CSS,
          paper: "receipt-58",
          lengthMm: 80,
          missing: "keep",
        }
      )
    ).toMatchObject({ widthMm: 58, heightMm: 80, missing: ["a"] });
    expect(
      renderDocument(
        template,
        { b: 100 },
        { title: "x", stylesheet: CSS, missing: "keep" }
      ).html
    ).toContain("{{a}}|1,00 TL");
  });

  test("should pass the compile options to a source", () => {
    expect(
      renderDocument(
        "{{> sign}}{{a | twice}}",
        { a: "x" },
        {
          title: "x",
          stylesheet: CSS,
          partials: { sign: "<i>imza</i>" },
          filters: { twice: (value) => `${String(value)}${String(value)}` },
        }
      ).html
    ).toContain("<i>imza</i>xx</body>");
  });

  test("a text template should be refused", () => {
    expect(() =>
      renderDocument("{{a}}", {}, { title: "x", stylesheet: CSS, mode: "text" })
    ).toThrow(
      'renderDocument: a document needs a template compiled in "html" mode'
    );
    expect(() =>
      renderDocument(
        compileTemplate("", { mode: "text" }),
        {},
        { title: "x", stylesheet: CSS }
      )
    ).toThrow(TypeError);
  });

  test("a template error should come through as it is", () => {
    expect(() =>
      renderDocument("{{a", {}, { title: "x", stylesheet: CSS })
    ).toThrow(TemplateError);
  });
});
