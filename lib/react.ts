// The React entry: the template editor (`belge-duzenleyici`) on @handijitcom/ui and
// @handijitcom/app-kit, its words and the draft check behind its preview. It reaches the pure
// entry by its published name. This file holds no logic; the list below IS the public contract.
import { checkDraft } from "./react/check-draft";
import type { DraftCheck, DraftCheckOptions } from "./react/check-draft";
import { TemplateEditor } from "./react/template-editor";
import type {
  SavedDraft,
  TemplateEditorProps,
  TemplateField,
} from "./react/template-editor";
import {
  DOC_TEMPLATE_EDITOR_TEXTS,
  DocTemplateTextsProvider,
  useDocTemplateTexts,
} from "./react/texts";
import type { DocTemplateEditorTexts, EditorTexts } from "./react/texts";

export {
  checkDraft,
  DOC_TEMPLATE_EDITOR_TEXTS,
  DocTemplateTextsProvider,
  TemplateEditor,
  useDocTemplateTexts,
};
export type {
  DocTemplateEditorTexts,
  DraftCheck,
  DraftCheckOptions,
  EditorTexts,
  SavedDraft,
  TemplateEditorProps,
  TemplateField,
};
