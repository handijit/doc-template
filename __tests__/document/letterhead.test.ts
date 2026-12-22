import { renderFooter, renderLetterhead } from "@handijitcom/document-theme";
import type { DocumentCompany } from "@handijitcom/document-theme";
import { describe, expect, test } from "vitest";

import {
  compileTemplate,
  FOOTER_PARTIAL,
  LETTERHEAD_PARTIAL,
  renderTemplate,
  TemplateError,
} from "../../lib/index";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

/** The user's company as `data_company` gives it (only its identity on a document). */
const FULL: DocumentCompany = {
  name: "Han & Dijit",
  legalName: "Örnek Oto Servis Ltd. Şti.",
  address: "Moda Cad. 1\nKadıköy / İstanbul",
  phone: "0216 123 45 67",
  email: "bilgi@example.com",
  website: "example.com",
  taxOffice: "Kadıköy",
  taxNumber: "1234567890",
  mersisNumber: "0123456789000015",
  logo: PNG,
};

const errorOf = (work: () => unknown): TemplateError => {
  try {
    work();
  } catch (error) {
    if (error instanceof TemplateError) return error;
    throw error;
  }
  throw new Error("no error");
};

describe("the theme's letterhead and footer partials", () => {
  test("a template should include the theme's letterhead and footer as they are", () => {
    const data = {
      company: FULL,
      document: { title: "FATURA", subtitle: "No: A-1" },
    };
    expect(
      renderTemplate(
        `{{> ${LETTERHEAD_PARTIAL}}}<p>gövde</p>{{> ${FOOTER_PARTIAL}}}`,
        data
      )
    ).toEqual({
      output: `${renderLetterhead(FULL, data.document)}<p>gövde</p>${renderFooter(FULL)}`,
      missing: [],
    });
  });

  test("only the theme's company fields should reach it, and an absent title none", () => {
    const company = {
      ...FULL,
      identityNumber: "12345678901",
      secret: { deep: true },
      logo: null,
    };
    expect(
      renderTemplate("{{> letterhead}}", { company, document: "x" }).output
    ).toBe(renderLetterhead({ ...FULL, logo: null }));
    expect(
      renderTemplate("{{> letterhead}}", {
        company: { name: "B" },
        document: { title: null, subtitle: "S" },
      }).output
    ).toBe(renderLetterhead({ name: "B" }, { subtitle: "S" }));
  });

  test("a missing company or company name should be listed, nothing drawn", () => {
    for (const data of [
      {},
      { company: null },
      { company: { email: "a@b" } },
      { company: { name: " " } },
    ])
      for (const partial of ["letterhead", "footer"])
        expect(renderTemplate(`{{> ${partial}}}`, data)).toEqual({
          output: "",
          missing: ["company.name"],
        });
  });

  test("a company the theme refuses should be invalid-value at the partial's tag", () => {
    for (const company of [
      "X",
      [],
      { name: "X", logo: "https://example.com/logo.png" },
      { name: 1 },
    ]) {
      const error = errorOf(() =>
        renderTemplate("ab\n{{> letterhead}}", { company })
      );
      expect(error).toMatchObject({
        code: "invalid-value",
        subject: "letterhead",
        line: 2,
        column: 1,
      });
    }
    expect(
      errorOf(() =>
        renderTemplate("{{> letterhead}}", {
          company: { name: "X" },
          document: { title: 1 },
        })
      ).code
    ).toBe("invalid-value");
    expect(
      errorOf(() =>
        renderTemplate("{{> footer}}", { company: { name: "X", phone: 5 } })
      ).subject
    ).toBe("footer");
  });

  test("the item of a loop named company should be the company it draws", () => {
    expect(
      renderTemplate("{{#each firms as company}}{{> footer}}{{/each}}", {
        firms: [{ name: "A" }, { name: "B" }],
      }).output
    ).toBe(renderFooter({ name: "A" }) + renderFooter({ name: "B" }));
  });

  test("a partial of the program's own by the same name should replace the theme's", () => {
    expect(
      compileTemplate("{{> letterhead}}{{> footer}}", {
        partials: { letterhead: "<h1>{{company.name}}</h1>", footer: "-" },
      }).render({ company: { name: "Kendi" } }).output
    ).toBe("<h1>Kendi</h1>-");
  });
});
