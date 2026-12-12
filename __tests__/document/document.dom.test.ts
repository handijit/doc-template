import { describe, expect, test } from "vitest";

import { escapeHtml, renderDocument } from "../../lib/index";

/** A stand-in for the theme stylesheet `readDocumentCss()` reads. */
const CSS = ".hd-doc{}";

// What a browser makes of the documents: the escaping is proved by parsing, not by reading
// strings.
const parse = (html: string): Document =>
  new DOMParser().parseFromString(html, "text/html");

const HOSTILE = [
  "<script>alert(1)</script>",
  '<img src=x onerror="alert(1)">',
  '"><svg onload=alert(1)>',
  "</td></tr></tbody></table><iframe src=x>",
  "'; background:url(javascript:alert(1)); '",
  "<!-- comment --><style>*{display:none}</style>",
  "{{constructor}}",
];

describe("a rendered document in a browser", () => {
  test("hostile values should stay text, in elements and in attributes", () => {
    const template =
      "{{#each values as v}}<p title=\"{{v}}\" data-x='{{v}}'>{{v}}</p>{{/each}}";
    const { html } = renderDocument(
      template,
      { values: HOSTILE },
      {
        title: HOSTILE[0] as string,
        stylesheet: CSS,
      }
    );
    const page = parse(html);

    expect(
      page.querySelectorAll("script, iframe, svg, img, style:not(head style)")
    ).toHaveLength(0);
    expect(page.querySelectorAll("style")).toHaveLength(1);
    const paragraphs = [...page.querySelectorAll("body > p")];
    expect(paragraphs.map((p) => p.textContent)).toEqual(HOSTILE);
    expect(paragraphs.map((p) => p.getAttribute("title"))).toEqual(HOSTILE);
    expect(paragraphs.map((p) => p.getAttribute("data-x"))).toEqual(HOSTILE);
    expect(page.title).toBe(HOSTILE[0]);
  });

  test("the document should carry its policy, its language and the theme's classes", () => {
    const { html } = renderDocument(
      "<h1>{{t}}</h1>",
      { t: "Başlık" },
      {
        title: "x",
        stylesheet: CSS,
        paper: "A5-landscape",
        lang: "tr",
      }
    );
    const page = parse(html);
    expect(page.documentElement.lang).toBe("tr");
    expect(
      page
        .querySelector('meta[http-equiv="Content-Security-Policy"]')
        ?.getAttribute("content")
    ).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'"
    );
    expect(page.body.className).toBe("hd-doc hd-doc--a5");
    expect(page.querySelector("body > h1")?.textContent).toBe("Başlık");
  });

  test("the letterhead should parse into its parts", () => {
    const { html } = renderDocument(
      "{{> letterhead}}",
      {
        company: {
          name: "Ç & Ş <Ltd>",
          address: "Satır 1\nSatır 2",
          taxOffice: "Kadıköy",
          taxNumber: "1234567890",
        },
        document: { title: "İRSALİYE" },
      },
      { title: "x", stylesheet: CSS }
    );
    const page = parse(html);
    expect(page.querySelector(".hd-letterhead__name")?.textContent).toBe(
      "Ç & Ş <Ltd>"
    );
    expect(
      [...page.querySelectorAll(".hd-letterhead__info")].map(
        (info) => info.textContent
      )
    ).toEqual([
      "Satır 1\nSatır 2",
      "Vergi dairesi: Kadıköy · Vergi no: 1234567890",
    ]);
    expect(page.querySelector(".hd-letterhead__title")?.textContent).toBe(
      "İRSALİYE"
    );
  });

  test("escapeHtml should round-trip any text through an element and an attribute", () => {
    const samples = [...HOSTILE, "a\tb\nc", 'Çağrı & Şükrü\'s "quote"'];
    for (const sample of samples) {
      const page = parse(
        `<p title="${escapeHtml(sample)}">${escapeHtml(sample)}</p>`
      );
      const p = page.querySelector("p") as HTMLParagraphElement;
      expect(p.textContent).toBe(sample);
      expect(p.getAttribute("title")).toBe(sample);
    }
  });
});
