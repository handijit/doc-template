import type { FunctionDefinition } from "@handijitcom/formula";
import { describe, expect, test } from "vitest";

import type { CompileOptions, RenderOptions } from "../../lib/index";
import {
  compileTemplate,
  renderTemplate,
  TemplateError,
  templateFields,
} from "../../lib/index";

const conditions = {
  variables: {
    tutar: { type: "number", scale: 2 },
    ödendi: { type: "boolean" },
    tür: { type: "text" },
    vade: { type: "date" },
    roller: { type: "list", item: { type: "text" } },
    "line.qty": { type: "number", scale: 4 },
    "cari.grup": { type: "text" },
  },
} as const satisfies CompileOptions["conditions"];

const text = (
  source: string,
  data: Record<string, unknown> = {},
  options: CompileOptions & RenderOptions = {}
): string =>
  renderTemplate(source, data, { mode: "text", conditions, ...options }).output;

const errorOf = (run: () => unknown): TemplateError => {
  try {
    run();
  } catch (error) {
    if (error instanceof TemplateError) return error;
    throw error;
  }
  throw new Error("no error");
};

describe("condition expressions", () => {
  test("an expression should choose the branch by @handijitcom/formula's answer", () => {
    const source =
      "{{#if tutar >= 1000 ve değil ödendi}}borç{{else if ödendi}}ödendi{{else}}küçük{{/if}}";
    expect(text(source, { tutar: 150_000, ödendi: false })).toBe("borç");
    expect(text(source, { tutar: 150_000, ödendi: true })).toBe("ödendi");
    expect(text(source, { tutar: 50_000, ödendi: false })).toBe("küçük");
  });

  test("texts, lists and days should compare the formula's way", () => {
    const data = {
      tür: "Fatura",
      roller: ["muhasebe"],
      vade: "2026-11-14",
      cari: { grup: "TOPTAN" },
    };
    expect(
      text(
        '{{#if tür içinde ["fatura"; "irsaliye"]}}a{{/if}}{{#if "muhasebe" içinde roller}}b{{/if}}{{#if vade > TARİH(2026; 11; 12)}}c{{/if}}{{#if cari.grup = "toptan"}}d{{/if}}',
        data
      )
    ).toBe("abcd");
  });

  test("an absent or null field should be boş: a comparison does not hold, unless turns it", () => {
    const source =
      "{{#if tutar >= 1000}}büyük{{else}}yok{{/if}}|{{#unless tutar >= 1000}}değil{{/unless}}";
    expect(text(source)).toBe("yok|değil");
    expect(text(source, { tutar: null })).toBe("yok|değil");
    expect(text("{{#if BOŞMU(tutar)}}boş{{/if}}", { tutar: undefined })).toBe(
      "boş"
    );
  });

  test("a field in an expression should not be missing, and should be in the field list", () => {
    const source =
      '{{#if tutar > 0 ve tür = "x"}}{{ad}}{{/if}}{{#each lines as line}}{{#if line.qty > 0}}{{line.name}}{{/if}}{{/each}}';
    expect(
      renderTemplate(
        source,
        { tutar: 1, tür: "x", lines: [{ qty: 10_000, name: "a" }, { qty: 0 }] },
        { mode: "text", conditions }
      )
    ).toEqual({ output: "a", missing: ["ad"] });
    expect(templateFields(source, { conditions })).toEqual([
      "tutar",
      "tür",
      "ad",
      "lines",
      "lines[].qty",
      "lines[].name",
    ]);
  });

  test("a loop item should be read by its name inside the loop", () => {
    expect(
      text(
        "{{#each lines as line}}{{#if line.qty >= 1}}+{{else}}-{{/if}}{{/each}}",
        { lines: [{ qty: 10_000 }, { qty: 9_999 }, {}] }
      )
    ).toBe("+--");
  });

  test("an expression without fields needs no declarations", () => {
    expect(
      renderTemplate("{{#if 1 < 2 ve %20 = 0,2}}ok{{/if}}", {}).output
    ).toBe("ok");
  });

  test("a single field name should stay the field's truth", () => {
    expect(
      text("{{#if ad}}x{{/if}}{{#if roller}}y{{/if}}", { ad: "a", roller: [] })
    ).toBe("x");
  });

  test("a condition should be quoted the formula's way: a doubled quote, braces and a backslash inside", () => {
    expect(
      text(
        '{{#if tür = "}}"}}a{{/if}}{{#if tür <> "say ""hi"""}}b{{/if}}{{#if "C:\\" = "C:\\"}}c{{/if}}',
        { tür: "}}" }
      )
    ).toBe("abc");
  });

  test("today should come from the render options", () => {
    const source = "{{#if GÜNFARKI(BUGÜN(); vade) <= 3}}yakın{{/if}}";
    expect(text(source, { vade: "2026-11-14" }, { today: "2026-11-12" })).toBe(
      "yakın"
    );
    expect(() => text(source, { vade: "2026-11-14" })).toThrow(
      /options\.today is required/
    );
  });

  test("the program's own functions should be called", () => {
    const functions = {
      ÇİFT: {
        parameters: [{ type: "number", scale: 0 }],
        result: { type: "boolean" },
        evaluate: ([value]) => (value as number) % 2 === 0,
      },
    } satisfies Record<string, FunctionDefinition>;
    expect(
      renderTemplate(
        "{{#if ÇİFT(2)}}çift{{/if}}",
        {},
        { conditions: { functions } }
      ).output
    ).toBe("çift");
  });

  test("a variable named like a prototype field should stay a value", () => {
    const data = JSON.parse('{"__proto__": "x"}') as Record<string, unknown>;
    expect(
      renderTemplate('{{#if __proto__ = "x"}}ok{{/if}}', data, {
        conditions: {
          variables: JSON.parse('{"__proto__": {"type": "text"}}'),
        },
      }).output
    ).toBe("ok");
  });

  test("a value that does not fit its declaration should be formula's TypeError", () => {
    expect(() => text("{{#if tutar > 1}}x{{/if}}", { tutar: 1.5 })).toThrow(
      TypeError
    );
  });
});

describe("condition errors", () => {
  test("an expression formula refuses should be invalid-condition at the problem, in its words", () => {
    const error = errorOf(() =>
      compileTemplate("a\n{{#if tutar > 0 ve tutr > 1}}x{{/if}}", {
        conditions,
      })
    );
    expect(error.code).toBe("invalid-condition");
    expect(error.subject).toBe("tutar > 0 ve tutr > 1");
    expect(error.offset).toBe(2 + "{{#if tutar > 0 ve ".length);
    expect([error.line, error.column]).toEqual([2, 20]);
    expect(error.message).toBe(
      "Satır 2, sütun 20: “tutar > 0 ve tutr > 1” koşulu yazılamıyor: “tutr” adında bir değer yok. Bunu mu demek istediniz: tutar?"
    );
  });

  test("else if and a partial should report their own place", () => {
    expect(
      errorOf(() =>
        compileTemplate("{{#if a}}{{else if   tutar >}}{{/if}}", { conditions })
      ).offset
    ).toBe("{{#if a}}{{else if   tutar >".length);
    const error = errorOf(() =>
      compileTemplate("{{> p}}", {
        partials: { p: "{{#unless 'x'}}{{/unless}}" },
      })
    );
    expect([error.code, error.partial, error.offset]).toEqual([
      "invalid-condition",
      "p",
      "{{#unless ".length,
    ]);
  });

  test("a result that is not a boolean should be refused", () => {
    expect(
      errorOf(() => compileTemplate("{{#if tutar + 1}}{{/if}}", { conditions }))
        .code
    ).toBe("invalid-condition");
  });

  test("an unclosed text should leave the tag unclosed", () => {
    expect(
      errorOf(() => compileTemplate('{{#if tür = "x}}a{{/if}}', { conditions }))
        .code
    ).toBe("unclosed-tag");
  });

  test("a problem the data makes should be condition-failed at the problem", () => {
    const error = errorOf(() =>
      text("x {{#if 1 / (tutar - tutar) > 1}}a{{/if}}", { tutar: 5 })
    );
    expect(error.code).toBe("condition-failed");
    expect(error.subject).toBe("1 / (tutar - tutar) > 1");
    // At the problem itself: the division.
    expect(error.offset).toBe("x {{#if 1 / ".length);
    expect(error.message).toMatch(
      /^Satır 1, sütun 13: “1 \/ \(tutar - tutar\) > 1” koşulu hesaplanamadı: Sıfıra bölünemez/
    );
  });

  test("the words should be the program's to change", () => {
    const error = errorOf(() =>
      compileTemplate("{{#if 1 +}}{{/if}}", {
        texts: { errors: { "invalid-condition": "Koşul: {detail}" } },
      })
    );
    expect(error.message).toMatch(/^Satır 1, sütun 10: Koşul: /);
  });

  test("malformed conditions should be the program's TypeError", () => {
    expect(() => compileTemplate("a", { conditions: [] as never })).toThrow(
      "compileTemplate: conditions must be an object"
    );
    expect(() =>
      compileTemplate("a", { conditions: { variables: [] as never } })
    ).toThrow("compileTemplate: conditions.variables must be an object");
    const deep = Array.from({ length: 17 }, () => "a").join(".");
    for (const name of ["@index", deep])
      expect(() =>
        compileTemplate("a", {
          conditions: { variables: { [name]: { type: "text" } } },
        })
      ).toThrow(`the condition variable "${name}" is not a field name`);
    // formula's own checks, once, at compile time.
    for (const declaration of ["number", { type: "nope" }])
      expect(() =>
        compileTemplate("a", {
          conditions: { variables: { x: declaration as never } },
        })
      ).toThrow(TypeError);
  });
});
