import type { TextOverrides } from "@handijitcom/app-kit";
import { fillText, mergeTexts } from "@handijitcom/app-kit";
import { renderFormPage, templateFields } from "@handijitcom/print";
import type { LabelTemplate } from "@handijitcom/print";

import type {
  FormLayout,
  FormOffsets,
  FormSheet,
  RenderedForm,
} from "../../types/form";
import type { TemplateContent } from "../../types/store";
import { TemplateError } from "../errors/template-error";
import type { RequiredField } from "../language/compile";
import { checkRequired } from "../language/compile";
import type { DocTemplateTexts } from "../texts/texts";
import { DOC_TEMPLATE_TEXTS } from "../texts/texts";

/** The options of `renderStoredForm`. */
type RenderFormOptions = {
  /** The document stylesheet inlined into the page (`readDocumentCss()` of `@handijitcom/print/node`). */
  stylesheet: string;
  /** The printer's calibration for this form, as the program saved it; none by default. */
  offsets?: FormOffsets;
  /** Snap positions to the printer's dots; none by default. */
  dpi?: number;
  /** Print the form on a larger sheet; the page is the form's size by default. */
  sheet?: FormSheet;
  /** Fields that must not be empty, besides the template's own. */
  required?: readonly RequiredField[];
  /** The program's words over `DOC_TEMPLATE_TEXTS` (the `required-empty` sentence). */
  texts?: TextOverrides<DocTemplateTexts>;
};

/** Every field a form's texts and codes bind (`{field}`), in order, each once. */
const formTemplateFields = (form: FormLayout): string[] =>
  templateFields(form as LabelTemplate);

/**
 * Fills a stored pre-printed form (a published revision, or a draft for its preview) with the
 * data and lays it out as one page aligned to the form (`@handijitcom/print`'s `renderFormPage`, in the theme's look):
 * the required fields' values under the data (a record's own value wins), moved by the
 * printer's calibration (`offsets`), on a page of the form's size or on `sheet`. A required
 * field that is empty stops it with `required-empty` (a form has no text, so the error stands at
 * its start). Throws a `TypeError` for a template that is not a form and a `RangeError` for a
 * calibration print finds wrong or a form that does not fit on its sheet.
 */
const renderStoredForm = (
  stored: { readonly content: TemplateContent },
  data: Readonly<Record<string, string>>,
  options: RenderFormOptions
): RenderedForm => {
  const { form } = stored.content.layout;
  if (form === undefined)
    throw new TypeError(
      "renderStoredForm: the template is not a pre-printed form; print it with renderStoredTemplate"
    );
  const values = { ...stored.content.values, ...data };
  const required = [
    ...stored.content.required,
    ...checkRequired(options.required),
  ];
  for (const { field, label } of required) {
    const value = Object.hasOwn(values, field) ? values[field] : undefined;
    if (typeof value === "string" && value.trim() !== "") continue;
    const texts = mergeTexts(DOC_TEMPLATE_TEXTS, options.texts);
    throw new TemplateError(
      "required-empty",
      fillText(texts.errors["required-empty"], {
        subject: field,
        detail: label,
      }),
      { partial: null, offset: 0, line: 1, column: 1, subject: field }
    );
  }
  const { offsets, dpi, sheet, stylesheet } = options;
  return renderFormPage(form as LabelTemplate, values, {
    css: stylesheet,
    ...(offsets === undefined ? {} : { offsets }),
    ...(dpi === undefined ? {} : { dpi }),
    ...(sheet === undefined ? {} : { sheet }),
  });
};

export type { RenderFormOptions };
export { formTemplateFields, renderStoredForm };
