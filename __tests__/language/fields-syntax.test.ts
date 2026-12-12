import { describe, expect, test } from "vitest";

import {
  compileTemplate,
  renderTemplate,
  templateFields,
} from "../../lib/index";

// connect-mesaj's lib/shared/template.ts (0.4.0, 53ab36e), word for word: the behaviour the
// `fields` syntax keeps for every template written for it (C0_HIZALAMA MS5).
const PLACEHOLDER = /\{\{\s*([\p{L}\p{N}_.-]+)\s*\}\}/gu;
const connectMesajRender = (
  template: string,
  values: Readonly<Record<string, string | number>>
): { text: string; missing: string[] } => {
  const missing: string[] = [];
  const text = template.replace(PLACEHOLDER, (whole, name: string) => {
    const value = Object.hasOwn(values, name) ? values[name] : undefined;
    if (value === undefined) {
      if (!missing.includes(name)) missing.push(name);
      return whole;
    }
    return String(value);
  });
  return { text, missing };
};
const connectMesajFields = (template: string): string[] => [
  ...new Set(
    [...template.matchAll(PLACEHOLDER)].map((match) => match[1] as string)
  ),
];

const fieldsRender = (
  template: string,
  values: Readonly<Record<string, string | number>>
): { text: string; missing: string[] } => {
  const { output, missing } = renderTemplate(template, values, {
    mode: "text",
    syntax: "fields",
    missing: "keep",
  });
  return { text: output, missing };
};

const values = {
  ad: "Ayşe",
  tutar: 1250,
  "müşteri.no": "M-1",
  "1": "birinci",
  "2": 2,
  ".a": "nokta",
  "a..b": "çift nokta",
  "-": "tire",
  "½": "yarım",
  "a.b": "düz",
  a: "a",
};

const templates = [
  "Sayın {{ad}}, {{ tutar }} TL borcunuz var. {{ad}}",
  "{{ad}} {{tarih}} {{tarih}} {{toString}} {{constructor}} {{__proto__}}",
  "{{ad}} {{ müşteri.no }} {{ad}}",
  "Merhaba {{1}}, {{ 2 }} adet ürününüz {{3}}.",
  "Kapanmayan {{ad",
  "{{",
  "}} {{ }} {{}}",
  "{{#etiket}} {{/etiket}} {{#if ad}}x{{/if}}",
  "{{! not }} {{!-- uzun --}} {{> parça}}",
  "\\{{ad}} \\{{",
  "{{{ad}}} {{{{ad}}}}",
  "{{ad | upper}} {{tutar|money}}",
  "{{.a}} {{a..b}} {{-}} {{½}} {{a.b}} {{a.}}",
  '{{ad "x"}} {{ad:1}} {{ @index }}',
  "{{ad}}{{ad}}{{yok}}{{ad}}",
  "satır\n{{ad}}\n  {{tutar}}  \n",
  "",
  "düz metin",
];

describe("the fields syntax", () => {
  test.each(templates)(
    "%j should render and list fields exactly as connect-mesaj did",
    (template) => {
      expect(fieldsRender(template, values)).toEqual(
        connectMesajRender(template, values)
      );
      expect(fieldsRender(template, {})).toEqual(
        connectMesajRender(template, {})
      );
      expect([...templateFields(template, { syntax: "fields" })]).toEqual(
        connectMesajFields(template)
      );
    }
  );

  test("connect-mesaj's own cases should give the same result", () => {
    expect(
      fieldsRender("Sayın {{ad}}, {{ tutar }} TL borcunuz var. {{ad}}", {
        ad: "Ayşe",
        tutar: 1250,
      })
    ).toEqual({ text: "Sayın Ayşe, 1250 TL borcunuz var. Ayşe", missing: [] });
    expect(
      fieldsRender("{{ad}} {{tarih}} {{tarih}} {{toString}}", { ad: "Ali" })
    ).toEqual({
      text: "Ali {{tarih}} {{tarih}} {{toString}}",
      missing: ["tarih", "toString"],
    });
  });

  test("a value should be written as the full syntax writes it, escaped in HTML", () => {
    expect(
      renderTemplate(
        "<b>{{ad}}</b>{{#if}}",
        { ad: "<Ayşe & Ali>" },
        { syntax: "fields" }
      ).output
    ).toBe("<b>&lt;Ayşe &amp; Ali&gt;</b>{{#if}}");
    expect(
      renderTemplate("{{ad}} {{yok}}", { ad: true }, { syntax: "fields" })
    ).toEqual({ output: "Evet ", missing: ["yok"] });
  });

  test("a nested value should be found by its dotted name too", () => {
    expect(
      renderTemplate(
        "{{müşteri.ad}}",
        { müşteri: { ad: "Ayşe" } },
        { mode: "text", syntax: "fields" }
      ).output
    ).toBe("Ayşe");
  });

  test("a number that is not a safe integer should be invalid-value, where connect-mesaj wrote String(value)", () => {
    for (const value of [1.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() =>
        renderTemplate("{{a}}", { a: value }, { syntax: "fields" })
      ).toThrow(
        expect.objectContaining({ code: "invalid-value", subject: "a" })
      );
  });

  test("the compiled template should say its syntax, and an unknown one should be refused", () => {
    expect(compileTemplate("{{a}}", { syntax: "fields" }).syntax).toBe(
      "fields"
    );
    expect(compileTemplate("{{a}}").syntax).toBe("full");
    expect(() =>
      compileTemplate("{{a}}", { syntax: "mustache" as never })
    ).toThrow(
      'compileTemplate: syntax must be "full" or "fields", received mustache'
    );
  });
});
