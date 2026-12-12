import { createFormat } from "@handijitcom/app-kit";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { StoredTemplate, TemplateRevision } from "../../lib/index";
import {
  checkDraft,
  DocTemplateTextsProvider,
  TemplateEditor,
} from "../../lib/react";
import type { TemplateEditorProps } from "../../lib/react";
import { DOC_TEMPLATE_TEXTS } from "../../lib/index";
import { violationsOf } from "../support/axe";
import { prepareDom, renderDom } from "../support/dom";

/** A stand-in for the theme stylesheet `readDocumentCss()` reads. */
const CSS = ".hd-doc{}";

const TEMPLATE: StoredTemplate = {
  id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c71",
  version: 1,
  key: "privacy.consent",
  name: "Aydınlatma metni",
  kind: "letter",
  builtin: true,
  draft: {
    source: '<p class="hd-text">{{kurum_metni}}</p><p>{{ad}}</p>',
    css: "",
    layout: { paper: "A4", lengthMm: null, margin: null },
    required: [{ field: "kurum_metni", label: "Kurumunuzun metni" }],
  },
  published: {
    id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c72",
    revisionNo: 3,
    publishedAt: "2026-11-14T07:00:00.000Z",
  },
  hasUnpublishedChanges: false,
  createdAt: "2026-11-01T07:00:00.000Z",
  updatedAt: "2026-11-14T07:00:00.000Z",
};

const REVISIONS: TemplateRevision[] = [
  {
    id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c72",
    templateId: TEMPLATE.id,
    key: TEMPLATE.key,
    revisionNo: 3,
    content: TEMPLATE.draft,
    note: "KVKK maddesi",
    publishedAt: "2026-11-14T07:00:00.000Z",
    publishedBy: "ayse",
  },
  {
    id: "0193a3c4-7e21-7a3b-9c4d-2f1e0b9a8c73",
    templateId: TEMPLATE.id,
    key: TEMPLATE.key,
    revisionNo: 2,
    content: TEMPLATE.draft,
    note: null,
    publishedAt: "2026-11-10T07:00:00.000Z",
    publishedBy: null,
  },
];

const SAMPLE = { kurum_metni: "Kişisel verileriniz…", ad: "Ayşe" };

const editor = (props: Partial<TemplateEditorProps> = {}) => {
  const onSave = vi.fn(async () => Promise.resolve());
  const onPublish = vi.fn(async () => Promise.resolve());
  const view = renderDom(
    <TemplateEditor
      stylesheet={CSS}
      template={TEMPLATE}
      sample={SAMPLE}
      onSave={onSave}
      onPublish={onPublish}
      testId="editor"
      {...props}
    />
  );
  const source = screen.getByLabelText("Şablon") as HTMLTextAreaElement;
  return { ...view, onSave, onPublish, source };
};

const frame = (): HTMLIFrameElement =>
  screen.getByTitle("Aydınlatma metni önizlemesi");

beforeEach(prepareDom);

describe("TemplateEditor", () => {
  test("the template's name, its state, and a preview of the sample in a frame that runs nothing", () => {
    editor();
    expect(
      screen.getByRole("heading", { name: "Aydınlatma metni" })
    ).toBeTruthy();
    expect(screen.getByText("Taslak")).toBeTruthy();
    expect(screen.getByText("Yayımda: sürüm 3")).toBeTruthy();
    expect(frame().getAttribute("sandbox")).toBe("");
    expect(frame().getAttribute("srcdoc")).toContain("<p>Ayşe</p>");
    expect(frame().getAttribute("srcdoc")).toContain("Content-Security-Policy");
  });

  test("an error as the user types, at its line and column; the cursor goes to it; publishing waits", async () => {
    const { source, user } = editor();
    fireEvent.change(source, {
      target: { value: "<p>{{ad}}</p>\n<p>{{ad | para}}</p>" },
    });
    expect(
      screen.getByText("Satır 2, sütun 11: “para” diye bir biçim yok.")
    ).toBeTruthy();
    expect(screen.queryByTitle("Aydınlatma metni önizlemesi")).toBeNull();
    expect(source.getAttribute("aria-invalid")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Hataya git" }));
    expect(source.selectionStart).toBe(24);
    expect(document.activeElement).toBe(source);
    expect(
      (screen.getByRole("button", { name: /Yayımla/u }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
  });

  test("an error in a partial has no place in this text to go to", () => {
    const { source } = editor({
      compile: { partials: { alt: "{{#if}}" } },
    });
    fireEvent.change(source, { target: { value: "{{> alt}}" } });
    expect(screen.getByText(/“alt” parçası, satır 1/u)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hataya git" })).toBeNull();
  });

  test("a field or a format goes in at the cursor, the cursor after it", async () => {
    const { source, user } = editor({
      fields: [
        { name: "kisi.ad", label: "Kişinin adı" },
        { name: "tarih", label: "Tarih" },
      ],
    });
    fireEvent.change(source, { target: { value: "<p></p>" } });
    source.setSelectionRange(3, 3);
    await user.click(
      screen.getByRole("button", { name: "“Kişinin adı” ekle" })
    );
    expect(source.value).toBe("<p>{{kisi.ad}}</p>");
    expect(source.selectionStart).toBe(14);
    source.setSelectionRange(12, 12);
    await user.click(screen.getByRole("button", { name: "“upper” ekle" }));
    expect(source.value).toBe("<p>{{kisi.ad | upper}}</p>");
    const formats = screen.getByRole("group", { name: "Biçimler" });
    expect(
      within(formats).getByRole("button", { name: "“radarchart” ekle" })
    ).toBeTruthy();
  });

  test("no field list without fields", () => {
    editor();
    expect(screen.queryByRole("group", { name: "Alanlar" })).toBeNull();
  });

  test("save: the draft's text, CSS and paper, by button or ⌘S, only when something changed", async () => {
    const { source, user, onSave } = editor();
    const save = screen.getByRole("button", {
      name: /Taslağı kaydet/u,
    }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.keyDown(source, { key: "s", ctrlKey: true });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(source, { target: { value: "<p>{{kurum_metni}}</p>" } });
    fireEvent.change(screen.getByLabelText("Stil (CSS)"), {
      target: { value: "p{margin:0}" },
    });
    expect(screen.getByText("Yayımlanmamış değişiklik var")).toBeTruthy();
    await user.click(save);
    expect(onSave).toHaveBeenCalledWith({
      source: "<p>{{kurum_metni}}</p>",
      css: "p{margin:0}",
      paper: "A4",
    });
    fireEvent.keyDown(source, { key: "s", ctrlKey: true });
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  test("the paper from the theme's list", async () => {
    const { user, onSave } = editor();
    await user.click(screen.getByRole("combobox", { name: /Kâğıt/u }));
    await user.click(
      await screen.findByRole("option", { name: "Kart (CR80)" })
    );
    await user.click(screen.getByRole("button", { name: /Taslağı kaydet/u }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ paper: "card-cr80" })
    );
  });

  test("publish: what is not saved is saved first, then published with the note; ⌘↵ too", async () => {
    const { source, user, onSave, onPublish } = editor();
    fireEvent.change(source, { target: { value: "<p>{{kurum_metni}}</p>" } });
    await user.type(screen.getByLabelText("Yayın notu"), "  Yeni madde ");
    await user.click(screen.getByRole("button", { name: /Yayımla/u }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onPublish).toHaveBeenCalledWith("Yeni madde", { version: 1 });
    expect(
      (screen.getByLabelText("Yayın notu") as HTMLInputElement).value
    ).toBe("");
    await act(async () => {
      fireEvent.keyDown(source, { key: "Enter", ctrlKey: true });
      await Promise.resolve();
    });
    expect(onPublish).toHaveBeenLastCalledWith(null, { version: 1 });
  });

  test("a saved draft that differs from the revision in print publishes without saving again", async () => {
    const { user, onSave, onPublish } = editor({
      template: { ...TEMPLATE, hasUnpublishedChanges: true },
    });
    await user.click(screen.getByRole("button", { name: /Yayımla/u }));
    expect(onSave).not.toHaveBeenCalled();
    expect(onPublish).toHaveBeenCalledWith(null, { version: 1 });
  });

  test("nothing to publish, nothing published: the shortcut does nothing", () => {
    const { source, onPublish } = editor();
    fireEvent.keyDown(source, { key: "Enter", ctrlKey: true });
    expect(onPublish).not.toHaveBeenCalled();
  });

  test("discard: only with a revision in print and a change, back to it", async () => {
    const onDiscard = vi.fn();
    const { source, user } = editor({ onDiscard });
    const discard = screen.getByRole("button", {
      name: "Taslağı at",
    }) as HTMLButtonElement;
    expect(discard.disabled).toBe(true);
    fireEvent.change(source, { target: { value: "x{{kurum_metni}}" } });
    await user.click(discard);
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  test("a template never published: its badge, and nothing to discard to", () => {
    editor({
      template: { ...TEMPLATE, published: null, hasUnpublishedChanges: true },
      onDiscard: vi.fn(),
    });
    expect(screen.getByText("Henüz yayımlanmadı")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Taslağı at" }) as HTMLButtonElement)
        .disabled
    ).toBe(true);
  });

  test("the revisions, the latest first, with their notes; one back into the draft", async () => {
    const onRestore = vi.fn();
    const { user } = editor({
      revisions: REVISIONS,
      onRestore,
      format: createFormat({ timeZone: "Europe/Istanbul" }),
    });
    expect(screen.getByText("Sürüm 3 · 14.11.2026 10:00")).toBeTruthy();
    expect(screen.getByText("· KVKK maddesi")).toBeTruthy();
    await user.click(
      screen.getAllByRole("button", { name: "Taslağa al" })[1] as HTMLElement
    );
    expect(onRestore).toHaveBeenCalledWith(REVISIONS[1]?.id);
  });

  test("revisions without the company's format show their day; without onRestore no button", () => {
    editor({ revisions: REVISIONS });
    expect(screen.getByText("Sürüm 2 · 2026-11-10")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Taslağa al" })).toBeNull();
  });

  test("no revision yet", () => {
    editor();
    expect(screen.getByText("Henüz yayımlanmış bir sürüm yok.")).toBeTruthy();
  });

  test("the required fields, and the warning when the sample leaves one empty; the preview stays", () => {
    editor({ sample: { ad: "Ayşe" } });
    expect(screen.getByText("Zorunlu alanlar")).toBeTruthy();
    expect(screen.getByText("Bu alanlar boşken belge basılmaz.")).toBeTruthy();
    expect(
      screen.getByText(
        "Satır 1, sütun 20: “Kurumunuzun metni” boş. Bu alana kurumunuzun metnini yazmadan belge basılamaz."
      )
    ).toBeTruthy();
    expect(frame()).toBeTruthy();
    expect(
      screen.getByText("Örnek veride değeri olmayan alanlar: kurum_metni")
    ).toBeTruthy();
  });

  test("the institution's text: typed into its box, cleared again, saved only when it changed", async () => {
    const { user, onSave } = editor({
      template: {
        ...TEMPLATE,
        draft: { ...TEMPLATE.draft, values: { kurum_metni: "Eski" } },
      },
    });
    const box = screen.getByLabelText(
      "Kurumunuzun metni"
    ) as HTMLTextAreaElement;
    const save = screen.getByRole("button", { name: /Taslağı kaydet/u });
    fireEvent.change(box, { target: { value: "Yeni" } });
    await user.click(save);
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ values: { kurum_metni: "Yeni" } })
    );
    fireEvent.change(box, { target: { value: "" } });
    await user.click(save);
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ values: {} })
    );
    // Back to the stored text, with the source changed: the values do not go.
    fireEvent.change(box, { target: { value: "Eski" } });
    fireEvent.change(screen.getByLabelText("Şablon"), {
      target: { value: "{{kurum_metni}} {{ad}}" },
    });
    await user.click(save);
    expect(
      (onSave.mock.lastCall as unknown[] | undefined)?.[0]
    ).not.toHaveProperty("values");
  });

  test("a new version from the store starts the edits over; the same one keeps them", () => {
    const props = {
      sample: SAMPLE,
      onSave: vi.fn(),
      onPublish: vi.fn(),
    };
    const view = renderDom(
      <TemplateEditor stylesheet={CSS} template={TEMPLATE} {...props} />
    );
    const source = screen.getByLabelText("Şablon") as HTMLTextAreaElement;
    fireEvent.change(source, { target: { value: "değişti {{kurum_metni}}" } });
    view.rerender(
      <TemplateEditor stylesheet={CSS} template={{ ...TEMPLATE }} {...props} />
    );
    expect(source.value).toBe("değişti {{kurum_metni}}");
    view.rerender(
      <TemplateEditor
        stylesheet={CSS}
        template={{
          ...TEMPLATE,
          version: 2,
          draft: { ...TEMPLATE.draft, source: "kaydedildi {{kurum_metni}}" },
        }}
        {...props}
      />
    );
    expect(source.value).toBe("kaydedildi {{kurum_metni}}");
  });

  test("the store's refusal, loading and a failed load", () => {
    const view = editor({ problem: "Bir sorun var." });
    expect(screen.getByText("Bir sorun var.")).toBeTruthy();
    view.unmount();
    renderDom(
      <TemplateEditor
        stylesheet={CSS}
        template={TEMPLATE}
        onSave={vi.fn()}
        onPublish={vi.fn()}
        error="Okunamadı"
        onRetry={vi.fn()}
      />
    );
    expect(screen.getByRole("alert").textContent).toContain("Okunamadı");
  });

  test("the program's words", () => {
    renderDom(
      <DocTemplateTextsProvider
        texts={{
          editor: { publish: "Yayına al" },
          errors: { "unknown-filter": "Biçim yok: {subject}" },
        }}
      >
        <TemplateEditor
          stylesheet={CSS}
          template={{
            ...TEMPLATE,
            draft: { ...TEMPLATE.draft, source: "{{a | b}}{{kurum_metni}}" },
          }}
          onSave={vi.fn()}
          onPublish={vi.fn()}
        />
      </DocTemplateTextsProvider>
    );
    expect(screen.getByRole("button", { name: /Yayına al/u })).toBeTruthy();
    expect(screen.getByText("Satır 1, sütun 7: Biçim yok: b")).toBeTruthy();
  });

  test("no accessibility violations", async () => {
    const { container } = editor({
      fields: [{ name: "ad", label: "Ad" }],
      revisions: REVISIONS,
      onRestore: vi.fn(),
      onDiscard: vi.fn(),
    });
    expect(await violationsOf(container)).toEqual([]);
  });
});

describe("checkDraft", () => {
  const base = {
    name: "x",
    stylesheet: CSS,
    sample: {},
    compile: {},
    texts: DOC_TEMPLATE_TEXTS,
  };

  test("a program's mistake in the options is not the template's error: it goes on", () => {
    expect(() =>
      checkDraft(TEMPLATE.draft, {
        ...base,
        compile: { filters: { money: () => "" } },
      })
    ).toThrow(TypeError);
  });

  test("without required fields nothing is reported beside the preview", () => {
    expect(
      checkDraft(
        { ...TEMPLATE.draft, required: [] },
        { ...base, today: "2026-11-14" }
      )
    ).toMatchObject({
      error: null,
      requiredEmpty: null,
      missing: ["kurum_metni", "ad"],
    });
  });
});
