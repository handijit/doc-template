import type { TemplateDefinition } from "../../types/store";
import { escapeHtml } from "../escape/escape-html";
import { DOC_TEMPLATE_TEXTS } from "../texts/texts";
import type { DocTemplateTexts } from "../texts/texts";

/** Options of `callListTemplate`. */
type CallListOptions = {
  /** The key it is installed under (default `call-list`); an installed one's never changes. */
  key?: string;
  /** The name a user sees; default the texts' `name`. */
  name?: string;
  /** The program's words over `DOC_TEMPLATE_TEXTS.callList` (`account`: danışan, veli …). */
  texts?: Partial<DocTemplateTexts["callList"]>;
};

/** A word of the texts inside the template: HTML, and never a tag of the language. */
const written = (word: string): string =>
  escapeHtml(word).replace(/\{\{/g, "\\{{");

/**
 * The list of people to call by phone (arama listesi, A4), of kind `report`, its last column
 * left blank for the caller's pen. Its data: `company`, `document` (`title`, `subtitle`) for the
 * letterhead and `rows`, each `position`, `account` (the name), `phone`, `title` (why) and
 * `dueOn` (a calendar day).
 */
const callListTemplate = ({
  key = "call-list",
  name,
  texts,
}: CallListOptions = {}): TemplateDefinition => {
  const words = { ...DOC_TEMPLATE_TEXTS.callList, ...texts };
  const heads = [
    "#",
    words.account,
    words.phone,
    words.subject,
    words.dueOn,
    words.note,
  ];
  return {
    key,
    name: name ?? words.name,
    kind: "report",
    paper: "A4",
    source: `{{> letterhead}}
<div class="hd-section">${written(words.heading)}</div>
<table class="hd-table">
<thead><tr>${heads.map((head) => `<th>${written(head)}</th>`).join("")}</tr></thead>
<tbody>
{{#each rows as row}}
<tr><td>{{row.position}}</td><td>{{row.account}}</td><td class="hd-mono">{{row.phone | phone | default:"–"}}</td><td>{{row.title}}</td><td>{{row.dueOn | day}}</td><td></td></tr>
{{else}}
<tr><td colspan="6" class="hd-muted">${written(words.empty)}</td></tr>
{{/each}}
</tbody>
</table>
<p class="hd-note">${written(words.hint)}</p>
{{> footer}}`,
  };
};

export type { CallListOptions };
export { callListTemplate };
