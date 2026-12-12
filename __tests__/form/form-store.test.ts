import { describe, expect, test } from "vitest";

import {
  promissoryNoteFormTemplate,
  stockLabelFormTemplate,
} from "../../lib/index";
import type { FormLayout, DocTemplateStoreError } from "../../lib/index";
import { CONSENT, refusal, setup } from "../support/store";

/** A stand-in for the theme stylesheet `readDocumentCss()` reads. */
const CSS = ".hd-doc{}";

const label = stockLabelFormTemplate("label-40x30", "paper");

describe("form templates in the store", () => {
  test("install keeps the starters in print as revision 1, their layouts in the layout column", () => {
    const { store, db } = setup();
    expect(store.install([promissoryNoteFormTemplate(), label])).toEqual([
      "form.promissory-note",
      "label.40x30.paper",
    ]);
    const note = store.get("form.promissory-note");
    expect(note).toMatchObject({
      kind: "promissory_note",
      builtin: true,
      hasUnpublishedChanges: false,
      published: { revisionNo: 1 },
    });
    expect(note.draft.layout.form).toEqual(promissoryNoteFormTemplate().form);
    expect(store.published("label.40x30.paper").content.layout.form).toEqual(
      label.form
    );
    expect(store.list({ kind: "label" }).map((each) => each.key)).toEqual([
      "label.40x30.paper",
    ]);
    // No new column: the form rides in the layout's JSON.
    const row = db
      .prepare("SELECT draft_layout FROM doctemplate_template WHERE key = ?")
      .get("label.40x30.paper") as { draft_layout: string };
    expect(JSON.parse(row.draft_layout)).toMatchObject({
      paper: { widthMm: 40, heightMm: 30 },
      form: label.form,
    });
  });

  test("renderForm fills the revision in print and names it; the calibration moves it", () => {
    const { store } = setup();
    store.install([label]);
    const data = { title: "Matkap", qr: "P-1", note: "Raf 3", code: "P-1" };
    const page = store.renderForm("label.40x30.paper", data, {
      stylesheet: CSS,
    });
    expect(page).toMatchObject({
      widthMm: 40,
      heightMm: 30,
      warnings: [],
      revisionId: store.published("label.40x30.paper").id,
    });
    expect(page.html).toContain("Matkap");
    const shifted = store.renderForm("label.40x30.paper", data, {
      stylesheet: CSS,
      offsets: { xMm: 0.5, yMm: 0.5 },
    });
    expect(shifted.html).not.toBe(page.html);
    expect(shifted.revisionId).toBe(page.revisionId);
    expect(() =>
      store.render("label.40x30.paper", data, { title: "x", stylesheet: CSS })
    ).toThrow(TypeError);
    expect(() =>
      store.renderPages("label.40x30.paper", [data], {
        title: "x",
        stylesheet: CSS,
      })
    ).toThrow(TypeError);
  });

  test("renderForm refuses an HTML template, and a form before its first publication", () => {
    const { store } = setup();
    store.install([CONSENT]);
    expect(() =>
      store.renderForm(
        "privacy.consent",
        { kurum_metni: "x" },
        { stylesheet: CSS }
      )
    ).toThrow(TypeError);
    store.create({ ...label, key: "own.label" });
    expect(
      refusal<DocTemplateStoreError>(() =>
        store.renderForm("own.label", {}, { stylesheet: CSS })
      ).reason
    ).toBe("NOT_PUBLISHED");
  });

  test("a changed layout is a draft until it is published; the old revision still prints the same", () => {
    const { store } = setup();
    store.install([label]);
    const before = store.get("label.40x30.paper");
    const form: FormLayout = {
      ...label.form,
      items: label.form.items.filter((item) => item.id !== "note"),
    };
    const saved = store.saveDraft(before.id, before.version, { form });
    expect(saved.hasUnpublishedChanges).toBe(true);
    expect(saved.draft.layout.form).toEqual(form);
    const { revision } = store.publish(saved.id, saved.version, {
      note: "Not kaldırıldı",
    });
    expect(revision.revisionNo).toBe(2);
    expect(
      store.revision(before.published?.id as string).content.layout.form
    ).toEqual(label.form);
  });

  test("the institution's text on a form: required, kept in the form, printed under the data", () => {
    const { store } = setup();
    const created = store.create({
      ...label,
      key: "own.label",
      required: [{ field: "title", label: "Kurumun adı" }],
    });
    const withValue = store.saveDraft(created.id, created.version, {
      values: { title: "Han Dijit" },
    });
    store.publish(withValue.id, withValue.version);
    expect(
      store.renderForm("own.label", { code: "X" }, { stylesheet: CSS }).html
    ).toContain("Han Dijit");
    // A required field the layout no longer binds cannot be published.
    const current = store.get("own.label");
    const dropped = store.saveDraft(current.id, current.version, {
      form: {
        ...label.form,
        items: label.form.items.filter((item) => item.id !== "title"),
      },
    });
    expect(
      refusal<DocTemplateStoreError>(() =>
        store.publish(dropped.id, dropped.version)
      ).reason
    ).toBe("REQUIRED_FIELD_REMOVED");
    // Emptied, the institution's text stops the print.
    const emptied = store.saveDraft(dropped.id, dropped.version, {
      form: label.form,
      values: { title: "" },
    });
    store.publish(emptied.id, emptied.version);
    expect(() =>
      store.renderForm("own.label", { code: "X" }, { stylesheet: CSS })
    ).toThrow(expect.objectContaining({ reason: "TEMPLATE" }));
  });

  test("a form's draft refuses a text, and an HTML template's draft a layout", () => {
    const { store } = setup();
    store.install([label, CONSENT]);
    const form = store.get("label.40x30.paper");
    expect(
      refusal<DocTemplateStoreError>(() =>
        store.saveDraft(form.id, form.version, { source: "<p></p>" })
      ).fields
    ).toHaveProperty("form");
    const html = store.get("privacy.consent");
    expect(
      refusal<DocTemplateStoreError>(() =>
        store.saveDraft(html.id, html.version, { form: label.form })
      ).fields
    ).toHaveProperty("form");
  });
});
