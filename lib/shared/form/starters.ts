import type { LabelPaperName } from "@handijitcom/print";
import {
  LABEL_STOCKS,
  promissoryNoteTemplate,
  stockLabelTemplate,
} from "@handijitcom/print";

import type { FormLayout } from "../../types/form";
import type { TemplateDefinition } from "../../types/store";

// The pre-printed forms a program starts from, as template definitions for the store's
// `install`: print draws the layouts, the store keeps them as the user changes them.

/** The key and the name a starter template is installed under. */
type StarterOptions = {
  /** Default per starter: `form.promissory-note`, `label.<size>.<stock>`. */
  key?: string;
  /** The name a user sees; default per starter. */
  name?: string;
};

/** The label materials of `stockLabelFormTemplate` (print's `LabelStockId`). */
type FormLabelStock = "paper" | "waterproof" | "outdoor";

/** A definition of a form template: its layout instead of a text. */
type FormTemplateDefinition = TemplateDefinition & { form: FormLayout };

/**
 * A note (bono) printed whole on a blank A5 sheet in landscape, as a form template of kind
 * `promissory_note` (`@handijitcom/print`'s `promissoryNoteTemplate`: every element TTK 776 asks
 * for). Fill it with print's `promissoryNoteFields`.
 */
const promissoryNoteFormTemplate = ({
  key = "form.promissory-note",
  name = "Bono (A5 yatay)",
}: StarterOptions = {}): FormTemplateDefinition => ({
  key,
  name,
  kind: "promissory_note",
  source: "",
  form: promissoryNoteTemplate(),
});

/**
 * A label of one of the theme's service label sizes (`label-40x30`, `label-60x40`,
 * `label-100x50`) on one of print's stocks, as a form template of kind `label` (`@handijitcom/print`'s `stockLabelTemplate`: the
 * title, a QR code with a note beside it or a second QR code of `{link}`, and the code). Throws
 * a `RangeError` for a size or stock print does not have.
 */
const stockLabelFormTemplate = (
  paper: LabelPaperName,
  stockId: FormLabelStock,
  { secondQr = false, ...starter }: StarterOptions & { secondQr?: boolean } = {}
): FormTemplateDefinition => {
  const form = stockLabelTemplate(paper, stockId, { secondQr });
  const stock = LABEL_STOCKS.find((each) => each.id === stockId);
  const size = `${String(form.widthMm)} × ${String(form.heightMm)} mm`;
  return {
    key:
      starter.key ??
      `label.${paper.slice("label-".length)}.${stockId}${secondQr ? ".link" : ""}`,
    name:
      starter.name ??
      `Etiket ${size}, ${(stock as { name: string }).name}${secondQr ? ", iki QR kod" : ""}`,
    kind: "label",
    source: "",
    form,
  };
};

export type { FormLabelStock, FormTemplateDefinition, StarterOptions };
export { promissoryNoteFormTemplate, stockLabelFormTemplate };
