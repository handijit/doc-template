import { createFormat } from "@handijitcom/app-kit";
import { describe, expect, test, vi } from "vitest";

import type { CompileOptions, RenderOptions } from "../../lib/index";
import {
  compileTemplate,
  renderTemplate,
  TemplateError,
} from "../../lib/index";

const html = (
  source: string,
  data: Record<string, unknown> = {},
  options: CompileOptions & RenderOptions = {}
) => renderTemplate(source, data, options);

const renderError = (
  source: string,
  data: Record<string, unknown>,
  options: CompileOptions & RenderOptions = {}
): TemplateError => {
  try {
    renderTemplate(source, data, options);
  } catch (error) {
    if (error instanceof TemplateError) return error;
    throw error;
  }
  throw new Error(`rendered: ${source}`);
};

/** `["a", <hole>, "c"]`: a sparse list, its middle item never set. */
const holey = (): string[] => {
  const list = ["a"];
  list[2] = "c";
  return list;
};

describe("values", () => {
  test("every value should be escaped in an HTML template, and the template's own markup kept", () => {
    expect(
      html('<p class="x">{{a}}</p><img alt="{{b}}">', {
        a: "<script>alert(1)</script>",
        b: '" onerror="alert(1)',
      }).output
    ).toBe(
      '<p class="x">&lt;script&gt;alert(1)&lt;/script&gt;</p><img alt="&quot; onerror=&quot;alert(1)">'
    );
  });

  test("a text template should write values as they are", () => {
    expect(
      renderTemplate("{{a}}", { a: "<b>&" }, { mode: "text" }).output
    ).toBe("<b>&");
  });

  test("texts, safe integers and bigints should print as they are, null as nothing", () => {
    expect(
      html("{{s}}|{{n}}|{{neg}}|{{zero}}|{{big}}|{{empty}}|{{none}}", {
        s: "x",
        n: 1250,
        neg: -3,
        zero: 0,
        big: 12345678901234567890n,
        empty: "",
        none: null,
      })
    ).toEqual({ output: "x|1250|-3|0|12345678901234567890||", missing: [] });
  });

  test("a yes/no value should print as the texts' words", () => {
    expect(html("{{a}} {{b}}", { a: true, b: false }).output).toBe(
      "Evet Hayır"
    );
    expect(
      html(
        "{{a}} {{b}}",
        { a: true, b: false },
        { texts: { values: { yes: "Var", no: "Yok" } } }
      ).output
    ).toBe("Var Yok");
  });

  test.each([
    ["a fraction", 1.5],
    ["NaN", Number.NaN],
    ["an unsafe integer", 2 ** 53],
    ["an object", { a: 1 }],
    ["a list", [1]],
    ["a function", () => 1],
    ["a symbol", Symbol("s")],
    ["a date", new Date(0)],
  ])("%s printed without a format should be refused", (_name, value) => {
    const error = renderError("x {{a}}", { a: value });
    expect(error.code).toBe("invalid-value");
    expect(error.subject).toBe("a");
    expect(error.offset).toBe(2);
  });
});

describe("fields", () => {
  test("a missing field should write nothing and be listed once, in order", () => {
    expect(
      html("{{b}}{{a}}{{b}}{{c.d}}{{#if x}}{{e}}{{/if}}", { c: {} })
    ).toEqual({ output: "", missing: ["b", "a", "c.d"] });
  });

  test("keep should write a missing field's tag as written, escaped in HTML", () => {
    expect(
      html("Sayın {{ ad }} <{{x | upper}}>", {}, { missing: "keep" })
    ).toEqual({
      output: "Sayın {{ ad }} &lt;{{x | upper}}&gt;"
        .replace("&lt;{{", "<{{")
        .replace("}}&gt;", "}}>"),
      missing: ["ad", "x"],
    });
    expect(
      renderTemplate(
        "{{a}} {{b}}",
        { a: "<" },
        { mode: "text", missing: "keep" }
      )
    ).toEqual({ output: "< {{b}}", missing: ["b"] });
    expect(
      html('{{a | default:"<x>"}} {{b}}', { b: undefined }, { missing: "keep" })
    ).toEqual({ output: "&lt;x&gt; {{b}}", missing: ["b"] });
  });

  test("an undefined value should count as missing, a null one as empty", () => {
    expect(html("{{a}}{{b}}", { a: undefined, b: null })).toEqual({
      output: "",
      missing: ["a"],
    });
  });

  test("only the data's own fields should be read: no prototype, no method, no class", () => {
    class Customer {
      name = "own";
      get secret(): string {
        return "getter";
      }
    }
    expect(
      html(
        "{{toString}}|{{constructor.name}}|{{__proto__}}|{{a.length}}|{{c.name}}|{{list.length}}|{{list.push}}|{{s.length}}",
        { a: "text", c: new Customer(), list: [1, 2], s: "abc" }
      )
    ).toEqual({
      output: "|||||2||",
      missing: [
        "toString",
        "constructor.name",
        "__proto__",
        "a.length",
        "c.name",
        "list.push",
        "s.length",
      ].filter((field) => field !== "list.length"),
    });
  });

  test("an own __proto__ key of parsed JSON should be read as data", () => {
    expect(
      html(
        "{{__proto__.x}}",
        JSON.parse('{"__proto__":{"x":"data"}}') as Record<string, unknown>
      ).output
    ).toBe("data");
  });

  test("rows with a null prototype (node:sqlite's) should be read", () => {
    const row = Object.assign(Object.create(null) as Record<string, unknown>, {
      name: "Çay",
    });
    expect(html("{{row.name}}", { row }).output).toBe("Çay");
  });

  test("a list should be read by index only at its own items", () => {
    expect(
      html("{{l.0}}|{{l.2}}|{{l.01}}|{{l.-1}}", { l: holey() }).missing
    ).toEqual(["l.01", "l.-1"]);
  });

  test("flat keys with dots should be found, the longest first, falling back to shorter ones", () => {
    expect(html("{{musteri.ad}}", { "musteri.ad": "Ayşe" }).output).toBe(
      "Ayşe"
    );
    expect(
      html("{{a.b.c}}", { "a.b": { c: "inner" }, a: { b: { c: "outer" } } })
        .output
    ).toBe("inner");
    expect(
      html("{{a.b.c}}", { "a.b": { x: 1 }, a: { b: { c: "outer" } } }).output
    ).toBe("outer");
    expect(html("{{a.b.c}}", { a: { "b.c": "flat inside" } }).output).toBe(
      "flat inside"
    );
  });

  test("the data should be a plain object", () => {
    const template = compileTemplate("{{a}}");
    for (const data of [null, [], "x", new Date(), 1]) {
      expect(() =>
        template.render(data as unknown as Record<string, unknown>)
      ).toThrow("render: expected the data as a plain object of fields");
    }
  });
});

describe("loops", () => {
  test("the loop values should describe the innermost loop", () => {
    expect(
      html(
        "{{#each rows as row}}{{@index}}{{@number}}{{#if @first}}F{{/if}}{{#if @last}}L{{/if}}/{{@count}}[{{#each row as cell}}{{@number}}{{cell}}{{/each}}]{{/each}}",
        { rows: [["a"], ["b", "c"]] }
      ).output
    ).toBe("01F/2[1a]12L/2[1b2c]");
  });

  test("a loop value outside a loop should be missing", () => {
    expect(html("{{@index}}{{#if @first}}x{{/if}}")).toEqual({
      output: "",
      missing: ["@index"],
    });
  });

  test("an item's name should hide a field of the same name, and outer names stay readable", () => {
    expect(
      html("{{#each items as name}}{{name.x}}:{{title}};{{/each}}{{name}}", {
        items: [{ x: "a" }, { x: "b" }],
        name: "outer",
        title: "T",
      }).output
    ).toBe("a:T;b:T;outer");
    expect(
      html("{{#each items as item}}{{item.x}}{{title}};{{/each}}{{item}}", {
        items: [{ x: "a" }, { x: "b" }],
        title: "T",
        item: "outer",
      }).output
    ).toBe("aT;bT;outer");
  });

  test("an absent, null or empty list should write else; a holey list its holes as missing", () => {
    const source = "{{#each l as x}}<{{x}}>{{else}}-{{/each}}";
    expect(html(source).output).toBe("-");
    expect(html(source, { l: null }).output).toBe("-");
    expect(html(source, { l: undefined }).output).toBe("-");
    expect(html(source, { l: [] }).output).toBe("-");
    expect(html(source, { l: holey() })).toEqual({
      output: "<a><><c>",
      missing: ["x"],
    });
  });

  test("a value that is not a list should be refused", () => {
    for (const l of ["abc", { 0: "a" }, 3]) {
      const error = renderError("{{#each l as x}}{{x}}{{/each}}", { l });
      expect(error.code).toBe("invalid-value");
      expect(error.subject).toBe("l");
    }
  });
});

describe("conditions", () => {
  test.each([
    [undefined, false],
    [null, false],
    [false, false],
    [0, false],
    [0n, false],
    [Number.NaN, false],
    ["", false],
    [[], false],
    [true, true],
    [1, true],
    [-1, true],
    [1n, true],
    ["0", true],
    [" ", true],
    [[0], true],
    [{}, true],
  ])("%s should be %s", (value, expected) => {
    expect(html("{{#if v}}y{{else}}n{{/if}}", { v: value }).output).toBe(
      expected ? "y" : "n"
    );
  });

  test("an absent field in a condition should not be missing", () => {
    expect(
      html("{{#if a.b}}y{{/if}}{{#unless c}}n{{/unless}}").missing
    ).toEqual([]);
  });
});

describe("partials", () => {
  test("a partial should render with the same data and loop items", () => {
    expect(
      html(
        "{{#each lines as line}}{{> row}}{{/each}}",
        { lines: [{ name: "a" }, { name: "<b>" }], sep: ";" },
        { partials: { row: "{{line.name}}{{sep}}" } }
      ).output
    ).toBe("a;&lt;b&gt;;");
  });

  test("partials should include partials, and be read once", () => {
    const template = compileTemplate("{{> a}}{{> b}}{{> a}}", {
      partials: { a: "A{{> c}}", b: "B{{> c}}", c: "C", unused: "{{" },
    });
    expect(template.partials).toEqual(["c", "a", "b"]);
    expect(template.render({}).output).toBe("ACBCAC");
  });

  test("an unknown partial should be refused where it is included", () => {
    const error = (() => {
      try {
        compileTemplate("x", {});
        compileTemplate("ab{{> nope}}", { partials: { other: "" } });
      } catch (caught) {
        return caught as TemplateError;
      }
      throw new Error("compiled");
    })();
    expect(error.code).toBe("unknown-partial");
    expect(error.subject).toBe("nope");
    expect(error.offset).toBe(2);
    expect(error.partial).toBeNull();
  });

  test("an unknown partial inside a partial should name that partial", () => {
    try {
      compileTemplate("{{> a}}", { partials: { a: "\n {{> b}}" } });
      throw new Error("compiled");
    } catch (error) {
      expect(error).toMatchObject({
        code: "unknown-partial",
        partial: "a",
        line: 2,
        column: 2,
        subject: "b",
        message: "“a” parçası, satır 2, sütun 2: “b” diye bir parça yok.",
      });
    }
  });

  test("partials that include each other should be refused with the chain", () => {
    for (const [partials, chain] of [
      [{ a: "{{> a}}" }, "a → a"],
      [
        { a: "{{> b}}", b: "{{#if x}}{{> c}}{{/if}}", c: "{{> b}}" },
        "b → c → b",
      ],
    ] as const) {
      try {
        compileTemplate("{{> a}}", { partials });
        throw new Error("compiled");
      } catch (error) {
        expect(error).toMatchObject({ code: "partial-cycle", subject: chain });
      }
    }
  });

  test("a syntax error inside a partial should name the partial", () => {
    expect(() =>
      compileTemplate("{{> a}}", { partials: { a: "{{#if x}}" } })
    ).toThrow("“a” parçası, satır 1, sütun 1: “if” bloğu kapatılmamış");
  });

  test("a render error inside a partial should name the partial and its position", () => {
    try {
      renderTemplate("{{> a}}", { v: {} }, { partials: { a: "ab\ncd {{v}}" } });
      throw new Error("rendered");
    } catch (error) {
      expect(error).toMatchObject({
        code: "invalid-value",
        partial: "a",
        line: 2,
        column: 4,
        offset: 6,
      });
    }
  });

  test("partial options should be checked", () => {
    expect(() =>
      compileTemplate("", { partials: [] as unknown as Record<string, string> })
    ).toThrow(
      "compileTemplate: partials must be an object of template sources by name"
    );
    expect(() =>
      compileTemplate("", {
        partials: null as unknown as Record<string, string>,
      })
    ).toThrow(TypeError);
    expect(() => compileTemplate("", { partials: { "a b": "" } })).toThrow(
      'compileTemplate: "a b" is not a partial name'
    );
    expect(() =>
      compileTemplate("", {
        partials: { a: 1 } as unknown as Record<string, string>,
      })
    ).toThrow('compileTemplate: partial "a" is not a string');
  });
});

describe("limits and options", () => {
  test("an output past the limit should stop the render", () => {
    const template = compileTemplate("{{#each l as x}}{{x}}{{/each}}");
    const data = { l: ["abc", "def", "ghi"] };
    expect(template.render(data, { maxLength: 9 }).output).toBe("abcdefghi");
    const error = (() => {
      try {
        template.render(data, { maxLength: 8 });
      } catch (caught) {
        return caught as TemplateError;
      }
      throw new Error("rendered");
    })();
    expect(error.code).toBe("too-large");
    expect(error.subject).toBe("8");
    expect(error.message).toBe(
      "Satır 1, sütun 1: Belge 8 karakter sınırını aşıyor."
    );
  });

  test("a limit that is not a positive whole number should fall back to 10,000,000", () => {
    const template = compileTemplate("{{a}}");
    const big = "x".repeat(20);
    for (const maxLength of [
      0,
      -1,
      1.5,
      Number.NaN,
      "5" as unknown as number,
    ]) {
      expect(template.render({ a: big }, { maxLength }).output).toBe(big);
    }
    expect(() => template.render({ a: "x".repeat(10_000_001) })).toThrow(
      TemplateError
    );
  });

  test("missing should be empty or keep", () => {
    expect(() =>
      compileTemplate("").render({}, { missing: "drop" as "keep" })
    ).toThrow('render: missing must be "empty" or "keep", received drop');
  });

  test("the source and the mode should be checked", () => {
    expect(() => compileTemplate(null as unknown as string)).toThrow(
      "compileTemplate: expected the template's source as a string, received null"
    );
    expect(() => compileTemplate(1 as unknown as string)).toThrow(
      "received number"
    );
    expect(() => compileTemplate("", { mode: "markdown" as "html" })).toThrow(
      'compileTemplate: mode must be "html" or "text", received markdown'
    );
  });

  test("a compiled template should be frozen and say what it is", () => {
    const template = compileTemplate("{{a}}", { mode: "text" });
    expect(Object.isFrozen(template)).toBe(true);
    expect(template.mode).toBe("text");
    expect(template.source).toBe("{{a}}");
    expect(Object.isFrozen(template.fields)).toBe(true);
    expect(Object.isFrozen(template.partials)).toBe(true);
  });

  test("a compiled template should render many times with different data", () => {
    const template = compileTemplate("{{a}}");
    expect(template.render({ a: "1" }).output).toBe("1");
    expect(template.render({}).missing).toEqual(["a"]);
    expect(template.render({ a: "2" })).toEqual({ output: "2", missing: [] });
  });

  test("the company's format should be used for numbers and dates", () => {
    const format = createFormat({ timeZone: "UTC", liraSign: true });
    expect(
      html(
        "{{at | datetime}} {{total | money}}",
        { at: "2026-11-10T22:30:00.000Z", total: 123456 },
        { format }
      ).output
    ).toBe("10.11.2026 22:30 ₺1.234,56");
    expect(
      html("{{at | datetime}}", { at: "2026-11-10T22:30:00.000Z" }).output
    ).toBe("11.11.2026 01:30");
  });

  test("the data should not be changed", () => {
    const data = Object.freeze({ l: Object.freeze([Object.freeze({ a: 1 })]) });
    expect(html("{{#each l as x}}{{x.a | number}}{{/each}}", data).output).toBe(
      "1"
    );
  });

  test("a getter in the data should be read once per use, as data", () => {
    const read = vi.fn(() => "value");
    const data = {};
    Object.defineProperty(data, "a", { get: read, enumerable: true });
    expect(html("{{a}}", data).output).toBe("value");
    expect(read).toHaveBeenCalledTimes(1);
  });
});
