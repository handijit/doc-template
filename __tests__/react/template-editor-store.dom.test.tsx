import { fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, test } from "vitest";

import type { StoredTemplate } from "../../lib/index";
import { TemplateEditor } from "../../lib/react";
import type { DocTemplateStore } from "../../lib/sqlite";
import { prepareDom, renderDom } from "../support/dom";
import { CONSENT, setup } from "../support/store";

/** A stand-in for the theme stylesheet `readDocumentCss()` reads. */
const CSS = ".hd-doc{}";

// The editor over a real template store, wired the way the README tells a program to: no
// stand-in for the save or the publication, so the store's optimistic lock is in the loop.

/** The program's screen: it reloads the template after each write, and shows a refusal. */
const Host = ({ store }: { store: DocTemplateStore }): ReactElement => {
  const [template, setTemplate] = useState<StoredTemplate>(() =>
    store.get(CONSENT.key)
  );
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = <T,>(work: () => T): T | undefined => {
    try {
      setProblem(null);
      return work();
    } catch (error) {
      setProblem((error as Error).message);
      return undefined;
    }
  };
  return (
    <TemplateEditor
      stylesheet={CSS}
      template={template}
      sample={{ kisi: { ad: "Ayşe" } }}
      revisions={store.revisions(template.id)}
      problem={problem}
      onSave={(patch) =>
        attempt(() => {
          const saved = store.saveDraft(template.id, template.version, patch);
          setTemplate(saved);
          return saved;
        })
      }
      onPublish={(note, { version }) => {
        attempt(() => {
          setTemplate(store.publish(template.id, version, { note }).template);
        });
      }}
    />
  );
};

beforeEach(prepareDom);

describe("TemplateEditor over the template store", () => {
  test("a changed draft published at once is saved, then published at the saved version", async () => {
    const { store } = setup();
    store.install([CONSENT]);
    const { user } = renderDom(<Host store={store} />);
    fireEvent.change(screen.getByLabelText("Şablon"), {
      target: {
        value: "<h1>Rıza</h1><p>{{kurum_metni}}</p><p>{{kisi.ad}}</p>",
      },
    });
    await user.type(screen.getByLabelText("Yayın notu"), "Başlık");
    await user.click(screen.getByRole("button", { name: /Yayımla/u }));
    // Only the sample's empty institution text is reported; the store refused nothing.
    expect(
      screen
        .queryAllByRole("alert")
        .filter((alert) => !(alert.textContent ?? "").includes("boş"))
    ).toEqual([]);
    const published = store.published(CONSENT.key);
    expect(published.revisionNo).toBe(2);
    expect(published.note).toBe("Başlık");
    expect(published.content.source).toBe(
      "<h1>Rıza</h1><p>{{kurum_metni}}</p><p>{{kisi.ad}}</p>"
    );
    expect(await screen.findByText("Yayımda: sürüm 2")).toBeTruthy();
  });

  test("the institution's text written in the editor prints on every document once published (K5)", async () => {
    const { store } = setup();
    store.install([CONSENT]);
    const data = { kisi: { ad: "Ayşe" }, company: { name: "Kurs" } };
    expect(() =>
      store.render(CONSENT.key, data, { title: "Rıza", stylesheet: CSS })
    ).toThrowError(expect.objectContaining({ reason: "TEMPLATE" }));
    const { user } = renderDom(<Host store={store} />);
    fireEvent.change(screen.getByLabelText("Kurumunuzun metni"), {
      target: { value: "Kurs A.Ş. kişisel verilerinizi…" },
    });
    await user.modEnter();
    await user.click(screen.getByRole("button", { name: /Yayımla/u }));
    // Only the sample's empty institution text is reported; the store refused nothing.
    expect(
      screen
        .queryAllByRole("alert")
        .filter((alert) => !(alert.textContent ?? "").includes("boş"))
    ).toEqual([]);
    expect(store.published(CONSENT.key).content.values).toEqual({
      kurum_metni: "Kurs A.Ş. kişisel verilerinizi…",
    });
    const printed = store.render(CONSENT.key, data, {
      title: "Rıza",
      stylesheet: CSS,
    });
    expect(printed.html).toContain("Kurs A.Ş. kişisel verilerinizi…");
    expect(printed.html).toContain("<p>Ayşe</p>");
  });
});
