import { DataError } from "@handijitcom/data";
import { describe, expect, test } from "vitest";

import { DocTemplateStoreError } from "../../lib/index";
import { CARD, CERTIFICATE, CONSENT, refusal, setup } from "../support/store";

/** A stand-in for the theme stylesheet `readDocumentCss()` reads. */
const CSS = ".hd-doc{}";

describe("install", () => {
  test("adds the program's templates that are missing, each in print as revision 1", () => {
    const { store } = setup();
    expect(store.install([CONSENT, CERTIFICATE])).toEqual([
      "privacy.consent",
      "assessment.certificate",
    ]);
    const consent = store.get("privacy.consent");
    expect(consent).toMatchObject({
      key: "privacy.consent",
      name: "Aydınlatma ve açık rıza",
      kind: "letter",
      builtin: true,
      version: 1,
      hasUnpublishedChanges: false,
      published: { revisionNo: 1 },
    });
    expect(consent.draft.required).toEqual([
      { field: "kurum_metni", label: "Kurumunuzun metni" },
    ]);
    expect(store.published("privacy.consent")).toMatchObject({
      revisionNo: 1,
      key: "privacy.consent",
      templateId: consent.id,
      note: null,
      publishedBy: "ayse",
    });
  });

  test("idempotent: run at every start, it adds nothing twice and keeps the user's text", () => {
    const { store } = setup();
    store.install([CONSENT]);
    const before = store.get("privacy.consent");
    store.saveDraft(before.id, before.version, {
      source: "<p>{{kurum_metni}}</p>",
    });
    expect(store.install([CONSENT, CARD])).toEqual(["people.card"]);
    expect(store.get("privacy.consent").draft.source).toBe(
      "<p>{{kurum_metni}}</p>"
    );
    expect(store.revisions(before.id)).toHaveLength(1);
  });

  test("a required field a new program version adds is laid over the built-in draft", () => {
    const { store } = setup();
    store.install([CONSENT]);
    store.install([
      {
        ...CONSENT,
        required: [
          { field: "kurum_metni", label: "Kurumunuzun metni" },
          { field: "veri_sorumlusu", label: "Veri sorumlusu" },
        ],
      },
    ]);
    const consent = store.get("privacy.consent");
    expect(consent.draft.required.map((each) => each.field)).toEqual([
      "kurum_metni",
      "veri_sorumlusu",
    ]);
    expect(consent.version).toBe(2);
    // The same definition again writes nothing.
    store.install([CONSENT]);
    expect(store.get("privacy.consent").version).toBe(2);
  });

  test("a built-in template the user never changed takes the program's new text, as a new revision", () => {
    const { store } = setup();
    store.install([CARD]);
    const card = store.get("people.card");
    store.install([{ ...CARD, source: `${CARD.source}<p>Yeni</p>` }]);
    expect(store.published("people.card")).toMatchObject({
      revisionNo: 2,
      note: "Programın yeni sürümüyle gelen metin.",
    });
    expect(store.get("people.card")).toMatchObject({
      hasUnpublishedChanges: false,
      draft: { source: `${CARD.source}<p>Yeni</p>` },
    });
    // The same text again publishes nothing; a later version is the program's again.
    store.install([{ ...CARD, source: `${CARD.source}<p>Yeni</p>` }]);
    expect(store.revisions(card.id)).toHaveLength(2);
    store.install([
      { ...CARD, name: "Kimlik kartı", source: `${CARD.source}<p>Üç</p>` },
    ]);
    expect(store.published("people.card")).toMatchObject({ revisionNo: 3 });
    expect(store.get("people.card").name).toBe("Kimlik kartı");
    // A new name alone renames it, with nothing published.
    store.install([
      { ...CARD, name: "Kart", source: `${CARD.source}<p>Üç</p>` },
    ]);
    expect(store.get("people.card").name).toBe("Kart");
    expect(store.revisions(card.id)).toHaveLength(3);
  });

  test("a template the user published or has a draft of keeps the user's text", () => {
    const { store } = setup();
    store.install([CARD, CERTIFICATE]);
    // Published by the user: their revision stays in print.
    const card = store.get("people.card");
    const changed = store.saveDraft(card.id, card.version, {
      source: "<p>{{ad}}</p>",
    });
    store.publish(changed.id, changed.version, { note: "Kurumun kartı" });
    // A draft of theirs waiting: it is not replaced.
    const certificate = store.get("assessment.certificate");
    store.saveDraft(certificate.id, certificate.version, {
      source: "<p>Taslak</p>",
    });
    store.install([
      { ...CARD, source: `${CARD.source}<p>Yeni</p>` },
      { ...CERTIFICATE, source: `${CERTIFICATE.source}<p>Yeni</p>` },
    ]);
    expect(store.published("people.card")).toMatchObject({
      revisionNo: 2,
      note: "Kurumun kartı",
    });
    expect(store.get("assessment.certificate")).toMatchObject({
      hasUnpublishedChanges: true,
      draft: { source: "<p>Taslak</p>" },
      published: { revisionNo: 1 },
    });
  });

  test("a key the user took for a template of their own is left alone", () => {
    const { store } = setup();
    store.create({ ...CARD, name: "Benim kartım" });
    expect(store.install([CARD])).toEqual([]);
    expect(store.get("people.card")).toMatchObject({
      name: "Benim kartım",
      builtin: false,
      published: null,
    });
  });

  test("a program template that does not compile is refused, and nothing of the call is kept", () => {
    const { store } = setup();
    expect(
      refusal(() => store.install([CARD, { ...CONSENT, source: "{{#if a}}" }]))
    ).toMatchObject({
      name: "DocTemplateStoreError",
      code: "INVALID",
      reason: "TEMPLATE",
      fields: {
        source: "Satır 1, sütun 1: “if” bloğu kapatılmamış: “{{/if}}” ekleyin.",
      },
      details: {
        reason: "TEMPLATE",
        template: "unclosed-block",
        partial: null,
        offset: 0,
        line: 1,
        column: 1,
        subject: "if",
      },
    });
    expect(store.list()).toEqual([]);
  });
});

describe("create, list, get and remove", () => {
  test("a key shaped like an id is still found by its key (regression)", () => {
    const { store } = setup();
    const key = "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c71";
    const created = store.create({
      key,
      name: "Kod",
      kind: "letter",
      source: "a",
    });
    expect(store.get(key).id).toBe(created.id);
    expect(store.get(created.id).key).toBe(key);
  });

  test("a template of the user's own is a draft until published", () => {
    const { store } = setup();
    const letter = store.create({
      key: "letter.thanks",
      name: "Teşekkür yazısı",
      kind: "letter",
      source: "<p>Sayın {{ad}},</p>",
    });
    expect(letter).toMatchObject({
      builtin: false,
      published: null,
      hasUnpublishedChanges: true,
      draft: { layout: { paper: "A4", lengthMm: null, margin: null } },
    });
    expect(refusal(() => store.published("letter.thanks"))).toMatchObject({
      reason: "NOT_PUBLISHED",
      message:
        "“Teşekkür yazısı” şablonunun yayımlanmış sürümü yok; önce taslağı yayımlayın.",
    });
  });

  test("a key is unique among live templates", () => {
    const { store } = setup();
    store.create(CARD);
    expect(refusal(() => store.create(CARD))).toMatchObject({
      reason: "KEY_TAKEN",
      message: "“people.card” anahtarlı bir belge şablonu zaten var.",
      details: { key: "people.card" },
    });
  });

  test("the list by name, or of one kind; get by id or key", () => {
    const { store } = setup();
    store.install([CONSENT, CERTIFICATE, CARD]);
    expect(store.list().map((each) => each.name)).toEqual([
      "Aydınlatma ve açık rıza",
      "Kur tamamlama belgesi",
      "Öğrenci kartı",
    ]);
    expect(store.list({ kind: "card" }).map((each) => each.key)).toEqual([
      "people.card",
    ]);
    const card = store.get("people.card");
    expect(store.get(card.id)).toEqual(card);
    expect(refusal(() => store.get("nope"))).toMatchObject({
      code: "NOT_FOUND",
      message: "Belge şablonu bulunamadı.",
    });
    expect(
      refusal(() => store.get("0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c71"))
    ).toBeInstanceOf(DocTemplateStoreError);
  });

  test("a template of the user's own can be removed (its revisions stay); the program's cannot", () => {
    const { store, db } = setup();
    store.install([CARD]);
    const letter = store.create({
      key: "letter.thanks",
      name: "Teşekkür",
      kind: "letter",
      source: "x",
    });
    store.publish(letter.id, letter.version);
    store.remove(letter.id, letter.version);
    expect(refusal(() => store.get("letter.thanks")).code).toBe("NOT_FOUND");
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM doctemplate_revision").get()
    ).toEqual({ n: 2 });
    const card = store.get("people.card");
    expect(refusal(() => store.remove(card.id, card.version))).toMatchObject({
      reason: "BUILTIN",
      message:
        "“Öğrenci kartı” şablonu programla gelir, silinemez; taslağını değiştirebilirsiniz.",
    });
    // The key is free again.
    expect(store.create({ ...CARD, key: "letter.thanks" }).key).toBe(
      "letter.thanks"
    );
  });
});

describe("the draft", () => {
  test("saved under the optimistic lock; the template in print does not change", () => {
    const { store } = setup();
    store.install([CERTIFICATE]);
    const certificate = store.get("assessment.certificate");
    const saved = store.saveDraft(certificate.id, certificate.version, {
      name: "Sertifika",
      css: "h1{font-size:30pt}",
    });
    expect(saved).toMatchObject({
      name: "Sertifika",
      version: 2,
      hasUnpublishedChanges: true,
      published: { revisionNo: 1 },
    });
    expect(store.published(certificate.id).content.css).toBe("");
    const stale = refusal<DataError>(() =>
      store.saveDraft(certificate.id, certificate.version, { css: "" })
    );
    expect(stale).toBeInstanceOf(DataError);
    expect(stale.code).toBe("VERSION_CONFLICT");
  });

  test("a draft may hold a template that does not compile yet", () => {
    const { store } = setup();
    store.install([CARD]);
    const card = store.get("people.card");
    expect(
      store.saveDraft(card.id, card.version, { source: "{{#if" }).draft.source
    ).toBe("{{#if");
  });

  test("a bad field is refused with its sentence", () => {
    const { store } = setup();
    store.install([CARD]);
    const card = store.get("people.card");
    expect(
      refusal<DocTemplateStoreError>(() =>
        store.saveDraft(card.id, card.version, { paper: "A0" as never })
      ).fields
    ).toEqual({
      layout: "Kâğıt, uzunluk ya da kenar boşlukları kullanılamıyor.",
    });
  });

  test("a built-in template's required fields stay required, whatever the draft brings", () => {
    const { store } = setup();
    store.install([CONSENT]);
    const consent = store.get("privacy.consent");
    const saved = store.saveDraft(consent.id, consent.version, {
      required: [{ field: "imza", label: "İmza" }],
    });
    expect(saved.draft.required.map((each) => each.field)).toEqual([
      "kurum_metni",
      "imza",
    ]);
    // A template of the user's own: the user decides.
    const letter = store.create({
      key: "letter.own",
      name: "Yazı",
      kind: "letter",
      source: "{{a}}",
      required: ["a"],
    });
    expect(
      store.saveDraft(letter.id, letter.version, { required: [] }).draft
        .required
    ).toEqual([]);
  });

  test("discarded: back to the revision in print", () => {
    const { store } = setup();
    store.install([CARD]);
    const card = store.get("people.card");
    const changed = store.saveDraft(card.id, card.version, { source: "x" });
    const back = store.discardDraft(card.id, changed.version);
    expect(back.draft).toEqual(store.published("people.card").content);
    expect(back.hasUnpublishedChanges).toBe(false);
    const own = store.create({ ...CARD, key: "own.card" });
    expect(
      refusal(() => store.discardDraft(own.id, own.version))
    ).toMatchObject({ code: "WRONG_STATUS", reason: "NOT_PUBLISHED" });
  });
});

describe("publish and the revisions", () => {
  test("the draft as the next revision, with a note and the publisher; the template's version stays", () => {
    const { store } = setup();
    store.install([CARD]);
    const card = store.get("people.card");
    const draft = store.saveDraft(card.id, card.version, {
      paper: "card-cr80-portrait",
    });
    const { template, revision } = store.publish(card.id, draft.version, {
      note: " Dikey kart ",
    });
    expect(revision).toMatchObject({
      revisionNo: 2,
      note: "Dikey kart",
      publishedBy: "ayse",
      content: { layout: { paper: "card-cr80-portrait" } },
    });
    expect(template).toMatchObject({
      version: draft.version,
      hasUnpublishedChanges: false,
      published: { id: revision.id, revisionNo: 2 },
    });
    expect(store.revisions(card.id).map((each) => each.revisionNo)).toEqual([
      2, 1,
    ]);
    expect(store.revision(revision.id)).toEqual(revision);
    expect(refusal(() => store.revision("nope")).code).toBe("NOT_FOUND");
  });

  test("nothing to publish when the draft is what is in print", () => {
    const { store } = setup();
    store.install([CARD]);
    const card = store.get("people.card");
    expect(refusal(() => store.publish(card.id, card.version))).toMatchObject({
      reason: "NO_CHANGES",
      message: "Taslakta yayımlanmamış bir değişiklik yok.",
    });
  });

  test("a draft that does not compile is refused with the language's error at its place", () => {
    const { store } = setup();
    store.install([CARD]);
    const card = store.get("people.card");
    const draft = store.saveDraft(card.id, card.version, {
      source: "{{ad | para}}",
    });
    expect(refusal(() => store.publish(card.id, draft.version))).toMatchObject({
      code: "INVALID",
      reason: "TEMPLATE",
      details: { template: "unknown-filter", line: 1, column: 8 },
    });
  });

  test("the program's formats, partials and conditions are what a template may use", () => {
    const { store } = setup({
      compile: {
        filters: { plaka: (value) => String(value).toUpperCase() },
        partials: { altbilgi: "<footer>{{kurum}}</footer>" },
      },
    });
    const own = store.create({
      key: "own.letter",
      name: "Yazı",
      kind: "letter",
      source: "{{p | plaka}}{{> altbilgi}}",
    });
    store.publish(own.id, own.version);
    expect(
      store.render(
        "own.letter",
        { p: "34 abc", kurum: "Kurs" },
        { title: "Yazı", stylesheet: CSS }
      ).html
    ).toContain("34 ABC<footer>Kurs</footer>");
  });

  test("the institution's text cannot be taken out of the template (K5)", () => {
    const { store } = setup();
    store.install([CONSENT]);
    const consent = store.get("privacy.consent");
    const draft = store.saveDraft(consent.id, consent.version, {
      source: "<p>{{kisi.ad}}</p>",
    });
    expect(
      refusal(() => store.publish(consent.id, draft.version))
    ).toMatchObject({
      reason: "REQUIRED_FIELD_REMOVED",
      message:
        "“Kurumunuzun metni” alanı şablondan çıkarılamaz: kurumunuzun metni bu alana yazılır.",
    });
  });

  test("an earlier revision back into the draft, to publish again", () => {
    const { store } = setup();
    store.install([CARD]);
    const card = store.get("people.card");
    const first = store.published(card.id);
    const draft = store.saveDraft(card.id, card.version, { css: "p{}" });
    store.publish(card.id, draft.version);
    const restored = store.restoreRevision(card.id, draft.version, first.id);
    expect(restored.draft).toEqual(first.content);
    expect(restored.hasUnpublishedChanges).toBe(true);
    expect(store.publish(card.id, restored.version).revision.revisionNo).toBe(
      3
    );
    const other = store.create({ ...CARD, key: "other.card" });
    expect(
      refusal(() => store.restoreRevision(other.id, other.version, first.id))
        .code
    ).toBe("NOT_FOUND");
    expect(
      refusal(() => store.restoreRevision(card.id, restored.version, "nope"))
        .code
    ).toBe("NOT_FOUND");
  });

  test("a publication by the program itself has no publisher", () => {
    const { store } = setup({}, { actor: null });
    store.install([CARD]);
    expect(store.published("people.card").publishedBy).toBeNull();
  });

  test("a stale version publishes nothing", () => {
    const { store } = setup();
    store.install([CARD]);
    const card = store.get("people.card");
    store.saveDraft(card.id, card.version, { css: "a{}" });
    expect(
      refusal<DataError>(() => store.publish(card.id, card.version)).code
    ).toBe("VERSION_CONFLICT");
    expect(store.revisions(card.id)).toHaveLength(1);
  });
});

describe("printing from the store", () => {
  test("the revision in print, its id on the document for a reprint", () => {
    const { store } = setup();
    store.install([CERTIFICATE]);
    const document = store.render(
      "assessment.certificate",
      { kisi: { ad: "Ayşe" }, kur: "B1", kod: "ABCDEFGH2345" },
      { title: "Belge", stylesheet: CSS }
    );
    expect(document.revisionId).toBe(
      store.published("assessment.certificate").id
    );
    expect([document.widthMm, document.heightMm]).toEqual([297, 210]);
    expect(document.html).toContain("Doğrulama: ABCD-EFGH-2345");
    expect(document.html).toContain('src="data:image/svg+xml;base64,');
  });

  test("an empty institution text stops the print with the warning", () => {
    const { store } = setup();
    store.install([CONSENT]);
    expect(
      refusal(() =>
        store.render(
          "privacy.consent",
          { kisi: { ad: "Ayşe" }, company: { name: "Kurs" } },
          { title: "Rıza", stylesheet: CSS }
        )
      )
    ).toMatchObject({
      code: "INVALID",
      fields: { kurum_metni: expect.stringContaining("boş") as string },
      details: { template: "required-empty", subject: "kurum_metni" },
    });
  });

  test("a class's cards, one per page, on CR80", () => {
    const { store } = setup();
    store.install([CARD]);
    const cards = store.renderPages(
      "people.card",
      [
        { ad: "Ayşe", no: "K-0001" },
        { ad: "Ali", no: "K-0002" },
      ],
      { title: "Kartlar", stylesheet: CSS }
    );
    expect(cards.html.match(/hd-sheet"/gu)).toHaveLength(2);
    expect([cards.widthMm, cards.heightMm]).toEqual([85.6, 53.98]);
    expect(cards.revisionId).toBe(store.published("people.card").id);
  });

  test("the program's words reach the refusals", () => {
    const { store } = setup({ texts: { store: { NOT_FOUND: "Yok: {key}" } } });
    expect(refusal(() => store.get("x")).message).toBe("Yok: x");
  });
});
