import type {
  MarginsMm,
  PageSizeMm,
  PaperName,
} from "@handijitcom/document-theme";

import type { RequiredField } from "../shared/language/compile";
import type { FormLayout } from "./form";

/** How a stored template is laid out on paper (`createDocument`'s options). */
type TemplateLayout = {
  /** One of the theme's papers; a form's own size (`{ widthMm, heightMm }`) for a form. */
  paper: PaperName | PageSizeMm;
  /** A receipt roll's page length in millimetres; `null` for the default (or another paper). */
  lengthMm: number | null;
  /** The margins in millimetres; `null` for the paper's own. */
  margin: number | Partial<MarginsMm> | null;
  /**
   * A pre-printed form's layout (a cheque leaf, a note form, a label): the template is a form,
   * printed with `renderStoredForm`, its paper the form's size, its source and CSS empty. Absent
   * for an HTML template.
   */
  form?: FormLayout;
};
/** What a draft or a published revision holds: the template and how it is printed. */
type TemplateContent = {
  /** The template's source in the template language (`html` mode). */
  source: string;
  /** The template's own CSS, after the package's stylesheet. */
  css: string;
  layout: TemplateLayout;
  /** The fields a document cannot be printed without (the institution's own text). */
  required: readonly {
    field: string;
    label: string;
  }[];
  /**
   * The required fields' values the institution wrote into the template (K5: "kurumunuzun
   * metni"), by field: printed under the caller's data, so a record's own value wins. The store
   * always gives it (`{}` when none); a content without it has none.
   */
  values?: Readonly<Record<string, string>>;
};
/**
 * A template as a program ships it (`install`: the engine's and the sector package's
 * documents) or as a user adds one (a letter of the institution's own).
 */
type TemplateDefinition = {
  /** The program's name for it, unique: `enrollment.contract`, `collection.receipt-80`. */
  key: string;
  /** The name a user sees: "Kayıt sözleşmesi". */
  name: string;
  /**
   * What it is, for grouping: `contract`, `receipt`, `certificate`, `report_card`, `letter`,
   * `card`; for a form `cheque`, `promissory_note`, `label`.
   */
  kind: string;
  /** The text in the template language; `""` for a form. */
  source: string;
  css?: string;
  /** One of `@handijitcom/document-theme`'s papers; default `A4`. */
  paper?: PaperName;
  lengthMm?: number | null;
  margin?: number | Partial<MarginsMm> | null;
  required?: readonly RequiredField[];
  /**
   * A pre-printed form's layout (`@handijitcom/print`'s `LabelTemplate`) instead of a text: the
   * template is a form for good, with no source, CSS or paper of its own (the paper is the
   * form's size).
   */
  form?: FormLayout;
};
/** A change to a draft: the fields given replace the draft's own. */
type TemplateDraftPatch = {
  name?: string;
  source?: string;
  css?: string;
  paper?: PaperName;
  lengthMm?: number | null;
  margin?: number | Partial<MarginsMm> | null;
  required?: readonly RequiredField[];
  /**
   * The required fields' values (the institution's own text), by field; replaces the draft's.
   * An empty text leaves the field empty; a field that is not required is not kept.
   */
  values?: Readonly<Record<string, string>>;
  /** A form template's new layout; refused for an HTML template. */
  form?: FormLayout;
};
/**
 * A published revision: what was printed, kept forever (a document records the revision it
 * was printed with, so a reprint looks the same).
 */
type TemplateRevision = {
  readonly id: string;
  readonly templateId: string;
  /** The template's key. */
  readonly key: string;
  /** 1 for the first publication, then one more each time. */
  readonly revisionNo: number;
  readonly content: TemplateContent;
  /** What changed, in the publisher's words. */
  readonly note: string | null;
  /** The instant it was published (ISO 8601 UTC). */
  readonly publishedAt: string;
  /** The user who published it (`access` user id); `null` for the program's own. */
  readonly publishedBy: string | null;
};
/** A template with its draft and the revision in print. */
type StoredTemplate = {
  readonly id: string;
  /** The optimistic lock (data contract §2.4): pass it back to change the template. */
  readonly version: number;
  readonly key: string;
  readonly name: string;
  readonly kind: string;
  /** Installed by the program: it cannot be removed, only changed. */
  readonly builtin: boolean;
  /** What the user is editing. */
  readonly draft: TemplateContent;
  /** The revision in print; `null` before the first publication. */
  readonly published: {
    readonly id: string;
    readonly revisionNo: number;
    readonly publishedAt: string;
  } | null;
  /** Whether the draft differs from the revision in print. */
  readonly hasUnpublishedChanges: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type {
  StoredTemplate,
  TemplateContent,
  TemplateDefinition,
  TemplateDraftPatch,
  TemplateLayout,
  TemplateRevision,
};
