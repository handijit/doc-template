import { describe, expect, test } from "vitest";

import {
  callListTemplate,
  renderStoredTemplate,
  checkTemplateDefinition,
  DOC_TEMPLATE_TEXTS,
} from "../../lib/index";
import type { CallListOptions } from "../../lib/index";

const COMPANY = { name: "Örnek Oto Servis" };
const print = (
  options: CallListOptions,
  rows: readonly Record<string, unknown>[]
): string =>
  renderStoredTemplate(
    checkTemplateDefinition(DOC_TEMPLATE_TEXTS, callListTemplate(options)),
    {
      company: COMPANY,
      document: { title: "ARAMA LİSTESİ", subtitle: "14.12.2026" },
      rows,
    },
    { title: "Arama listesi", stylesheet: "" }
  ).html;

// The text already installed in published programs: a character changed here publishes a new
// revision in every customer's file.
const INSTALLED = `{{> letterhead}}
<div class="hd-section">ARANACAK MÜŞTERİLER</div>
<table class="hd-table">
<thead><tr><th>#</th><th>Müşteri</th><th>Telefon</th><th>Konu</th><th>Vade</th><th>Not</th></tr></thead>
<tbody>
{{#each rows as row}}
<tr><td>{{row.position}}</td><td>{{row.account}}</td><td class="hd-mono">{{row.phone | phone | default:"–"}}</td><td>{{row.title}}</td><td>{{row.dueOn | day}}</td><td></td></tr>
{{else}}
<tr><td colspan="6" class="hd-muted">Aranacak satır yok.</td></tr>
{{/each}}
</tbody>
</table>
<p class="hd-note">Aramada randevu verilirse listede işaretleyin.</p>
{{> footer}}`;

describe("callListTemplate", () => {
  test("sentinel: the default text is the one installed programs hold", () => {
    expect(callListTemplate({ key: "service.call-list" })).toEqual({
      key: "service.call-list",
      name: "Arama listesi",
      kind: "report",
      paper: "A4",
      source: INSTALLED,
    });
    expect(callListTemplate().key).toBe("call-list");
  });

  test("prints the rows, or that there is none", () => {
    const html = print({}, [
      {
        position: 1,
        account: "Can <Er>",
        phone: "05321234567",
        title: "Bakım",
        dueOn: "2026-12-14",
      },
      {
        position: 2,
        account: "Ada Su",
        phone: null,
        title: "Bakım",
        dueOn: "2026-12-15",
      },
    ]);
    expect(html).toContain("Can &lt;Er&gt;");
    expect(html).toContain("0532 123 45 67");
    expect(html).toContain('<td class="hd-mono">–</td>');
    expect(html).toContain("14.12.2026");
    expect(print({}, [])).toContain("Aranacak satır yok.");
  });

  test("takes the program's words, written as text and never as a tag", () => {
    const options: CallListOptions = {
      name: "Aranacak veliler",
      texts: { account: "Veli", heading: "A & {{B}}" },
    };
    expect(callListTemplate(options).name).toBe("Aranacak veliler");
    const html = print(options, []);
    expect(html).toContain("<th>Veli</th>");
    expect(html).toContain("A &amp; {{B}}");
  });
});
