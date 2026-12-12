import { describe, expect, test, vi } from "vitest";

import type { CompileOptions } from "../../lib/index";
import {
  compileTemplate,
  renderTemplate,
  TemplateError,
} from "../../lib/index";

const out = (
  source: string,
  data: Record<string, unknown> = {},
  options: CompileOptions = {}
): string => renderTemplate(source, data, options).output;

const errorOf = (run: () => unknown): TemplateError => {
  try {
    run();
  } catch (error) {
    if (error instanceof TemplateError) return error;
    throw error;
  }
  throw new Error("no error");
};

describe("number formats at the data contract's scales", () => {
  test("money, amount and price should write kuruş and Price4 the Turkish way", () => {
    expect(
      out(
        '{{a | money}}|{{a | money:"USD"}}|{{h | money:"HAS-G"}}|{{a | amount}}|{{j | amount:"JPY"}}|{{p | price}}|{{q | price}}|{{p | price:"EUR"}}',
        { a: 123456, h: 12345, j: 3750, p: 123456, q: 123000 }
      )
    ).toBe(
      "1.234,56 TL|1.234,56 USD|12,345 HAS-G|1.234,56|3.750|12,3456|12,30|12,3456 EUR"
    );
  });

  test("a currency may come from the data", () => {
    expect(
      out("{{#each lines as l}}{{l.amount | money:l.currency}};{{/each}}", {
        lines: [
          { amount: 100000, currency: "USD" },
          { amount: 250, currency: "TRY" },
        ],
      })
    ).toBe("1.000,00 USD;2,50 TL;");
  });

  test("a missing currency should leave the amount out, not print it in lira", () => {
    expect(
      renderTemplate("{{a | money:c}}", { a: 100 }, { missing: "keep" })
    ).toEqual({ output: "{{a | money:c}}", missing: ["c"] });
    expect(
      renderTemplate("[{{a | money:c}}]", { a: 100, c: undefined })
    ).toEqual({ output: "[]", missing: ["c"] });
  });

  test("quantity, scaled and number should show the decimals asked for", () => {
    expect(
      out(
        '{{q | quantity:3:"kg"}}|{{q | quantity:0}}|{{n | scaled:4}}|{{n | scaled:4:2}}|{{n | scaled:4:0:0}}|{{big | number}}|{{neg | number}}',
        { q: 25000, n: 125000, big: 1234567, neg: -1500 }
      )
    ).toBe("2,5 kg|3|12,5|12,50|13|1.234.567|-1.500");
  });

  test("rate, pct and ppm should write their scales", () => {
    expect(
      out("{{r | rate}}|{{p | pct}}|{{p2 | pct}}|{{m | ppm}}", {
        r: 34123456,
        p: 2000,
        p2: 1250,
        m: 17925,
      })
    ).toBe("34,123456|%20|%12,5|%1,7925");
  });

  test("words should name the unit Türk lirası as 0.1.4 did, kuruş alone untouched (regression)", () => {
    const cases: [number, string][] = [
      [0, "sıfır Türk lirası"],
      [50, "elli kuruş"],
      [101, "bir Türk lirası bir kuruş"],
      [-150, "eksi bir Türk lirası elli kuruş"],
      [100000000, "bir milyon Türk lirası"],
    ];
    for (const [a, words] of cases)
      expect(out("{{a | words}}", { a })).toBe(words);
  });

  test("words should write a lira amount in Turkish words", () => {
    expect(out("{{a | words}}", { a: 123456 })).toBe(
      "bin iki yüz otuz dört Türk lirası elli altı kuruş"
    );
  });

  test("an empty value should show the format's empty mark", () => {
    const formats = [
      "money",
      "amount",
      "price",
      "quantity:2",
      "scaled:2",
      "number",
      "rate",
      "pct",
      "ppm",
      "words",
      "day",
      "datetime",
    ];
    for (const format of formats) {
      expect(out(`{{v | ${format}}}`, { v: null })).toBe("–");
    }
  });

  test.each([
    ["money", "1.5"],
    ["money", '"12"'],
    ["amount", "true"],
    ["price", "NaN"],
    ["quantity:3", "1.5"],
    ["scaled:2", "1.5"],
    ["number", '"1"'],
    ["rate", "1.5"],
    ["pct", "1.5"],
    ["ppm", "1.5"],
    ["words", "1.5"],
  ])("%s of %s should be refused", (format, json) => {
    const error = errorOf(() =>
      renderTemplate(`ab {{v | ${format}}}`, {
        v: json === "NaN" ? Number.NaN : (JSON.parse(json) as unknown),
      })
    );
    expect(error.code).toBe("invalid-value");
    expect(error.subject).toBe(`v | ${format.split(":")[0]}`);
    expect(error.offset).toBe(9);
  });

  test("an unknown currency should be refused", () => {
    expect(
      errorOf(() => renderTemplate('{{a | money:"XYZ"}}', { a: 1 })).code
    ).toBe("invalid-value");
  });

  test("a value from the data given to a format should be checked like a written one", () => {
    expect(out("{{q | quantity:d}}", { q: 25000, d: 1 })).toBe("2,5");
    for (const d of [5, -1, 1.5, "2"]) {
      const error = errorOf(() =>
        renderTemplate("{{q | quantity:d}}", { q: 25000, d })
      );
      expect(error.code).toBe("invalid-value");
      expect(error.subject).toBe("q | quantity");
    }
    expect(
      errorOf(() => renderTemplate("{{a | money:c}}", { a: 1, c: 1 })).code
    ).toBe("invalid-value");
  });
});

describe("dates", () => {
  test("day should write a calendar day as it stands and an instant on its Istanbul day", () => {
    expect(
      out("{{d | day}}|{{i | day}}", {
        d: "2026-11-10",
        i: "2026-11-10T22:30:00.000Z",
      })
    ).toBe("10.11.2026|11.11.2026");
  });

  test("datetime should write an instant in Istanbul", () => {
    expect(out("{{i | datetime}}", { i: "2026-11-10T22:30:00.000Z" })).toBe(
      "11.11.2026 01:30"
    );
  });

  test.each([
    ["day", "10/11/2026"],
    ["day", "2026-13-01"],
    ["day", "0000-01-01"],
    ["day", 20261110],
    ["datetime", "2026-11-10"],
    ["datetime", 0],
  ])("%s of %s should be refused", (format, v) => {
    expect(errorOf(() => renderTemplate(`{{v | ${format}}}`, { v })).code).toBe(
      "invalid-value"
    );
  });
});

describe("text formats", () => {
  test("upper, lower and title should follow Turkish letters", () => {
    expect(
      out(
        "{{a | upper}}|{{b | lower}}|{{c | title}}|{{n | upper}}|{{z | upper}}",
        {
          a: "istanbul ılık",
          b: "İSTANBUL ILIK",
          c: "ışık çağrı",
          n: 12,
          z: null,
        }
      )
    ).toBe("İSTANBUL ILIK|istanbul ılık|Işık Çağrı|12|");
  });

  test("phone and iban should write valid numbers grouped and others as they are", () => {
    expect(
      out(
        "{{p | phone}}|{{x | phone}}|{{i | iban}}|{{y | iban}}|{{z | phone}}",
        {
          p: "05321234567",
          x: "+49 30 1234",
          i: "TR330006100519786457841326",
          y: "DE89",
          z: null,
        }
      )
    ).toBe("0532 123 45 67|+49 30 1234|TR33 0006 1005 1978 6457 8413 26|DE89|");
  });

  test.each(["upper", "lower", "title", "phone", "iban"])(
    "%s of an object should be refused",
    (format) => {
      expect(
        errorOf(() => renderTemplate(`{{v | ${format}}}`, { v: {} })).code
      ).toBe("invalid-value");
      expect(
        errorOf(() => renderTemplate(`{{v | ${format}}}`, { v: 1.5 })).code
      ).toBe("invalid-value");
    }
  );

  test("default should stand in for an absent, null or empty value, and not count it missing", () => {
    const source = '{{v | default:"yok"}}';
    expect(renderTemplate(source, {})).toEqual({ output: "yok", missing: [] });
    expect(out(source, { v: null })).toBe("yok");
    expect(out(source, { v: "" })).toBe("yok");
    expect(out(source, { v: 0 })).toBe("0");
    expect(out(source, { v: false })).toBe("Hayır");
    expect(out('{{v | upper | default:"yok"}}', {})).toBe("yok");
    expect(out("{{v | default:fallback}}", { fallback: "data" })).toBe("data");
  });

  test("yesno should write a yes/no value in the given or the texts' words", () => {
    expect(
      out(
        '{{a | yesno}} {{b | yesno}} {{a | yesno:"Var":"Yok"}} {{b | yesno:"Var":"Yok"}} {{b | yesno:"Var"}} [{{n | yesno}}]',
        { a: true, b: false, n: null }
      )
    ).toBe("Evet Hayır Var Yok Hayır []");
    expect(errorOf(() => renderTemplate("{{v | yesno}}", { v: 1 })).code).toBe(
      "invalid-value"
    );
  });

  test("image should pass only a base64 data:image URL", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    const svg = "data:image/svg+xml;base64,PHN2Zy8+";
    expect(
      out('<img src="{{a | image}}"><img src="{{b | image}}">[{{n | image}}]', {
        a: png,
        b: svg,
        n: null,
      })
    ).toBe(`<img src="${png}"><img src="${svg}">[]`);
    for (const v of [
      "https://example.com/logo.png",
      "javascript:alert(1)",
      "data:text/html;base64,PHNjcmlwdD4=",
      'data:image/png;base64,AAA" onerror="x',
      "file:///etc/passwd",
      12,
    ]) {
      expect(errorOf(() => renderTemplate("{{v | image}}", { v })).code).toBe(
        "invalid-value"
      );
    }
  });

  test("formats should chain", () => {
    expect(out("{{a | money | upper}}", { a: 100, b: "x" })).toBe("1,00 TL");
    expect(out('{{a | default:"–" | upper}}', {})).toBe("–");
  });
});

describe("the program's own formats", () => {
  test("should take the value and the given values, and their result be escaped", () => {
    const tag = vi.fn(
      (value: unknown, left: unknown, right: unknown) =>
        `${String(left)}${String(value)}${String(right)}`
    );
    expect(
      renderTemplate(
        '{{a | tag:"<":r}}',
        { a: "x", r: 7 },
        { filters: { tag } }
      ).output
    ).toBe("&lt;x7");
    expect(tag).toHaveBeenCalledWith("x", "<", 7);
  });

  test("should print a number, and nothing for null or undefined", () => {
    const options = {
      filters: {
        double: (value: unknown) => (value as number) * 2,
        none: () => null,
        nothing: () => undefined,
      },
    };
    expect(
      out("{{a | double}}|{{a | none}}|{{a | nothing}}", { a: 21 }, options)
    ).toBe("42||");
  });

  test("a format that throws should throw as it is", () => {
    const failure = new Error("own failure");
    expect(() =>
      renderTemplate(
        "{{a | boom}}",
        { a: 1 },
        {
          filters: {
            boom: () => {
              throw failure;
            },
          },
        }
      )
    ).toThrow(failure);
  });

  test("a format's result that cannot be printed should be refused", () => {
    expect(
      errorOf(() =>
        renderTemplate(
          "{{a | half}}",
          { a: 3 },
          {
            filters: { half: (value) => (value as number) / 2 },
          }
        )
      ).code
    ).toBe("invalid-value");
  });

  test("a format given an absent value should still run", () => {
    expect(
      out(
        '{{a | say:"hi" | default:"-"}}',
        {},
        {
          filters: {
            say: (value, word) =>
              value === undefined ? null : `${String(word)}`,
          },
        }
      )
    ).toBe("-");
  });

  test("the filter options should be checked", () => {
    expect(() =>
      compileTemplate("", { filters: [] as unknown as Record<string, never> })
    ).toThrow(
      "compileTemplate: filters must be an object of functions by name"
    );
    expect(() => compileTemplate("", { filters: { "1x": () => "" } })).toThrow(
      'compileTemplate: "1x" is not a format name'
    );
    expect(() => compileTemplate("", { filters: { money: () => "" } })).toThrow(
      'compileTemplate: "money" is a built-in format'
    );
    expect(() =>
      compileTemplate("", {
        filters: { own: "x" as unknown as () => string },
      })
    ).toThrow('compileTemplate: filter "own" is not a function');
  });
});

describe("format checks at compile time", () => {
  test.each([
    ["{{a | nope}}", "unknown-filter", "nope"],
    ["{{a | toString}}", "unknown-filter", "toString"],
    ["{{a | constructor}}", "unknown-filter", "constructor"],
    ["{{a | money:1}}", "invalid-argument", "money"],
    ['{{a | money:"USD":"x"}}', "invalid-argument", "money"],
    ["{{a | quantity}}", "invalid-argument", "quantity"],
    ["{{a | quantity:5}}", "invalid-argument", "quantity"],
    ["{{a | quantity:-1}}", "invalid-argument", "quantity"],
    ['{{a | quantity:"3"}}', "invalid-argument", "quantity"],
    ["{{a | quantity:3:4}}", "invalid-argument", "quantity"],
    ["{{a | scaled}}", "invalid-argument", "scaled"],
    ["{{a | scaled:21}}", "invalid-argument", "scaled"],
    ["{{a | number:2}}", "invalid-argument", "number"],
    ["{{a | default}}", "invalid-argument", "default"],
    ["{{a | default:1}}", "invalid-argument", "default"],
    ['{{a | yesno:"a":"b":"c"}}', "invalid-argument", "yesno"],
  ])("%s → %s", (source, code, subject) => {
    const error = errorOf(() => compileTemplate(source));
    expect(error.code).toBe(code);
    expect(error.subject).toBe(subject);
    expect(error.offset).toBe(6);
  });

  test("an unknown format inside a block should be found at compile time", () => {
    expect(
      errorOf(() =>
        compileTemplate(
          "{{#each l as x}}{{#if y}}{{else}}{{x | nope}}{{/if}}{{else}}{{/each}}"
        )
      ).code
    ).toBe("unknown-filter");
    expect(
      errorOf(() =>
        compileTemplate("{{#each l as x}}{{else}}{{x | nope}}{{/each}}")
      ).code
    ).toBe("unknown-filter");
  });
});
