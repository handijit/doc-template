import { describe, expect, test } from "vitest";

import { PAPERS, pageStyle } from "@handijitcom/document-theme";

import {
  compileTemplate,
  createDocument,
  renderDocumentPages,
  TemplateError,
} from "../../lib/index";

/** A stand-in for the theme stylesheet `readDocumentCss()` reads. */
const CSS = ".hd-doc{}";

const CARD = `<div class="hd-card">
{{#if photo}}<img class="hd-card__photo" src="{{photo | image}}" alt="">{{/if}}
<div class="hd-card__body"><div class="hd-card__name">{{name}}</div>{{no}}</div>
<img class="hd-card__code" src="{{no | qr}}" alt="">
</div>`;

describe("the CR80 card", () => {
  test("85.60 × 53.98 mm across, or up, in the theme's card layout", () => {
    expect(PAPERS["card-cr80-portrait"]).toMatchObject({
      widthMm: 53.98,
      heightMm: 85.6,
    });
    const card = createDocument("<p>x</p>", {
      title: "Kart",
      stylesheet: CSS,
      paper: "card-cr80",
    });
    expect(card).toMatchObject({ widthMm: 85.6, heightMm: 53.98 });
    expect(card.html).toContain(pageStyle("card-cr80"));
    expect(card.html).toContain('<body class="hd-doc hd-doc--card">');
  });

  test("a card has no length of its own to change", () => {
    expect(() =>
      createDocument("", {
        title: "x",
        stylesheet: CSS,
        paper: "card-cr80",
        lengthMm: 60,
      })
    ).toThrow(RangeError);
  });
});

describe("renderDocumentPages", () => {
  const people = [
    { name: "Ayşe Yılmaz", no: "K-0001" },
    { name: "Ali <Kaya>", no: "K-0002", photo: null },
  ];

  test("one record per page in one document: a class's cards for the card printer", () => {
    const document = renderDocumentPages(CARD, people, {
      title: "Öğrenci kartları",
      stylesheet: CSS,
      paper: "card-cr80",
    });
    expect(document.html.match(/<section class="hd-sheet">/gu)).toHaveLength(2);
    expect(document.html).toContain("Ali &lt;Kaya&gt;");
    expect(document.missing).toEqual([]);
    expect([document.widthMm, document.heightMm]).toEqual([85.6, 53.98]);
  });

  test("the fields any record lacked, each once; a compiled template too", () => {
    const template = compileTemplate("{{name}} {{class}}");
    const document = renderDocumentPages(
      template,
      [{ name: "A" }, { name: "B" }, { class: "5A" }],
      { title: "x", stylesheet: CSS }
    );
    expect(document.missing).toEqual(["class", "name"]);
  });

  test("a required field empty in any record stops the whole document", () => {
    expect(() =>
      renderDocumentPages(CARD, people, {
        title: "x",
        stylesheet: CSS,
        required: ["photo"],
      })
    ).toThrow(TemplateError);
  });

  test("no record, a record list that is not a list, or a text-mode template is a program's mistake", () => {
    expect(() =>
      renderDocumentPages(CARD, [], { title: "x", stylesheet: CSS })
    ).toThrow("renderDocumentPages: expected a list of at least one record");
    expect(() =>
      renderDocumentPages(CARD, {} as never, { title: "x", stylesheet: CSS })
    ).toThrow(TypeError);
    expect(() =>
      renderDocumentPages(compileTemplate("x", { mode: "text" }), [{}], {
        title: "x",
        stylesheet: CSS,
      })
    ).toThrow('a template compiled in "html" mode');
  });
});
