import { describe, expect, test } from "vitest";

import type { TemplateErrorCode } from "../lib/index";
import {
  compileTemplate,
  DOC_TEMPLATE_TEXTS,
  renderTemplate,
  TemplateError,
} from "../lib/index";

const errorOf = (run: () => unknown): TemplateError => {
  try {
    run();
  } catch (error) {
    if (error instanceof TemplateError) return error;
    throw error;
  }
  throw new Error("no error");
};

describe("TemplateError", () => {
  test("should carry the code, the position and a Turkish sentence", () => {
    const error = errorOf(() =>
      compileTemplate("Sayın {{ad}},\n\tTutar: {{tutar | para}}")
    );
    expect(error).toBeInstanceOf(TemplateError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("TemplateError");
    expect(error).toMatchObject({
      code: "unknown-filter",
      partial: null,
      offset: 32,
      line: 2,
      column: 19,
      subject: "para",
      message: "Satır 2, sütun 19: “para” diye bir biçim yok.",
    });
  });

  test("the column should count characters, not UTF-16 code units", () => {
    const error = errorOf(() => compileTemplate("😀ş {{a."));
    expect(error).toMatchObject({ line: 1, column: 4, offset: 4 });
  });

  test("every code should have its sentence, with its subject filled in", () => {
    const cases: [string, TemplateErrorCode, string][] = [
      ["{{a", "unclosed-tag", "“{{” ile açılan etiket “}}” ile kapanmıyor."],
      ["{{}}", "empty-tag", "Etiketin içi boş."],
      ["{{a b}}", "invalid-expression", "“a b” etiketi anlaşılamadı."],
      ["{{a.}}", "invalid-path", "“a.” geçerli bir alan adı değil."],
      ["{{#with}}", "unknown-block", "“with” diye bir blok yok."],
      [
        "{{#if a}}",
        "unclosed-block",
        "“if” bloğu kapatılmamış: “{{/if}}” ekleyin.",
      ],
      ["{{/each}}", "unexpected-close", "“each” kapanışının açılışı yok."],
      [
        "{{#if a}}{{/each}}",
        "mismatched-close",
        "Açık olan blok “if”; önce onu kapatın.",
      ],
      ["{{else}}", "unexpected-else", "“else” burada kullanılamaz"],
      ["{{a | x}}", "unknown-filter", "“x” diye bir biçim yok."],
      [
        "{{a | money:1}}",
        "invalid-argument",
        "“money” biçimine verilen değerler uygun değil.",
      ],
      ["{{> x}}", "unknown-partial", "“x” diye bir parça yok."],
    ];
    for (const [source, code, sentence] of cases) {
      const error = errorOf(() => compileTemplate(source));
      expect(error.code).toBe(code);
      expect(error.message).toContain(sentence);
    }
    expect(
      errorOf(() => compileTemplate("{{> a}}", { partials: { a: "{{> a}}" } }))
        .message
    ).toBe(
      "“a” parçası, satır 1, sütun 1: Parçalar birbirini içeriyor: a → a."
    );
    expect(errorOf(() => renderTemplate("{{a}}", { a: {} })).message).toBe(
      "Satır 1, sütun 1: “a” için gelen değer kullanılamıyor."
    );
    expect(errorOf(() => compileTemplate("{{#if a}}".repeat(33))).message).toBe(
      "Satır 1, sütun 289: Bloklar en çok 32 kat iç içe olabilir."
    );
  });

  test("a program's words should replace the defaults, the others kept", () => {
    const error = errorOf(() =>
      compileTemplate("{{a | x}}", {
        texts: {
          errors: {
            position: "Line {line}, column {column}",
            "unknown-filter": "No format called {subject}.",
          },
        },
      })
    );
    expect(error.message).toBe("Line 1, column 7: No format called x.");
    expect(error.code).toBe("unknown-filter");
    expect(
      errorOf(() =>
        compileTemplate("{{a.}}", {
          texts: { errors: { position: "L{line}" } },
        })
      ).message
    ).toBe(
      `L1: ${DOC_TEMPLATE_TEXTS.errors["invalid-path"].replace("{subject}", "a.")}`
    );
  });

  test("a subject with braces should be written as it is", () => {
    expect(errorOf(() => compileTemplate('{{a | "{line}"}}')).message).toBe(
      'Satır 1, sütun 5: “a | "{line}"” etiketi anlaşılamadı.'
    );
  });

  test("an error can be made by hand, for a program's own checks", () => {
    const error = new TemplateError("invalid-value", "Tutar yok.", {
      partial: "row",
      offset: 3,
      line: 1,
      column: 4,
      subject: "total",
    });
    expect(error).toMatchObject({
      name: "TemplateError",
      message: "Tutar yok.",
      code: "invalid-value",
      partial: "row",
      offset: 3,
      line: 1,
      column: 4,
      subject: "total",
    });
  });
});
