import type { Format } from "@handijitcom/app-kit";
import {
  compileTemplate,
  renderStoredTemplate,
  TemplateError,
} from "@handijitcom/doc-template";
import type {
  CompileOptions,
  DocTemplateTexts,
  TemplateContent,
} from "@handijitcom/doc-template";

/** What the editor shows of a draft: its first error, its preview and what the sample lacks. */
type DraftCheck = {
  /** Why the template cannot be compiled or rendered with the sample; `null` when it can. */
  error: TemplateError | null;
  /** The preview's whole document; `null` when the template has an error. */
  html: string | null;
  /** The fields the sample has no value for. */
  missing: readonly string[];
  /** The first required field the sample leaves empty: the document would not print. */
  requiredEmpty: TemplateError | null;
};

/** What a draft is checked with: the program's compile options, the sample and the company's format. */
type DraftCheckOptions = {
  name: string;
  /** The document stylesheet (`readDocumentCss()` of `@handijitcom/print/node`). */
  stylesheet: string;
  sample: Readonly<Record<string, unknown>>;
  compile: Omit<CompileOptions, "mode" | "syntax" | "texts">;
  texts: DocTemplateTexts;
  format?: Format | undefined;
  today?: string | undefined;
};

/**
 * Compiles a draft and renders it with the sample, the way the store publishes and prints it:
 * an error in the template (its line and column), the preview, the fields the sample lacks,
 * and a required field it leaves empty. A required field does not stop the preview; it is
 * reported beside it.
 */
const checkDraft = (
  content: TemplateContent,
  { name, stylesheet, sample, compile, texts, format, today }: DraftCheckOptions
): DraftCheck => {
  const options = {
    ...compile,
    texts,
    title: name,
    stylesheet,
    ...(format === undefined ? {} : { format }),
    ...(today === undefined ? {} : { today }),
  };
  try {
    compileTemplate(content.source, options);
    const preview = renderStoredTemplate(
      { content: { ...content, required: [] } },
      sample,
      options
    );
    let requiredEmpty: TemplateError | null = null;
    if (content.required.length > 0) {
      try {
        renderStoredTemplate({ content }, sample, options);
      } catch (error) {
        requiredEmpty = error as TemplateError;
      }
    }
    return {
      error: null,
      html: preview.html,
      missing: preview.missing,
      requiredEmpty,
    };
  } catch (error) {
    // A layout the store would refuse, or a program's option, is not the template's error:
    // it goes on to the program.
    if (!(error instanceof TemplateError)) throw error;
    return { error, html: null, missing: [], requiredEmpty: null };
  }
};

export type { DraftCheck, DraftCheckOptions };
export { checkDraft };
