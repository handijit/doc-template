// The pure entry: the template language (fields, loops, formula conditions, partials; no eval,
// HTML escaping always on), the documents it lays out in @handijitcom/document-theme's look, the
// pre-printed forms, the checks and printing of stored templates and the verification codes. It
// holds no Node module and no React, so it loads in Electron's main process, the data process, a
// renderer and a worker alike. This file holds no logic; the list below IS the public contract.
import {
  FOOTER_PARTIAL,
  LETTERHEAD_PARTIAL,
  PAYMENT_PARTIAL,
} from "./shared/document/company-partials";
import type {
  CompanyBankAccount,
  PaidCompany,
} from "./shared/document/company-partials";
import { callListTemplate } from "./shared/document/call-list";
import type { CallListOptions } from "./shared/document/call-list";
import {
  applyChoices,
  DEFAULT_DOCUMENT_CHOICE_RULES,
  DOCUMENT_CHOICES,
  DOCUMENT_NOTE_LENGTH,
  isOffered,
  rulesInUse,
  shownChoices,
} from "./shared/document/choices";
import type {
  DocumentChoice,
  DocumentChoiceRule,
  DocumentChoiceRules,
  DocumentChoices,
} from "./shared/document/choices";
import { createDocument } from "./shared/document/create-document";
import type {
  DocumentOptions,
  PrintableDocument,
} from "./shared/document/create-document";
import {
  renderDocument,
  renderDocumentPages,
} from "./shared/document/render-document";
import type {
  RenderDocumentOptions,
  RenderedDocument,
} from "./shared/document/render-document";
import { TemplateError } from "./shared/errors/template-error";
import type {
  TemplateErrorCode,
  TemplateErrorDetails,
} from "./shared/errors/template-error";
import { escapeHtml } from "./shared/escape/escape-html";
import {
  formTemplateFields,
  renderStoredForm,
} from "./shared/form/render-form";
import type { RenderFormOptions } from "./shared/form/render-form";
import {
  promissoryNoteFormTemplate,
  stockLabelFormTemplate,
} from "./shared/form/starters";
import type {
  FormLabelStock,
  FormTemplateDefinition,
  StarterOptions,
} from "./shared/form/starters";
import type {
  ChartData,
  ChartKind,
  ChartSeries,
} from "./shared/graphics/chart";
import {
  compileTemplate,
  renderTemplate,
  templateFields,
} from "./shared/language/compile";
import type {
  CompiledTemplate,
  CompileOptions,
  RenderOptions,
  RequiredField,
} from "./shared/language/compile";
import { BUILTIN_FILTER_NAMES } from "./shared/language/filters";
import type { TemplateFilter } from "./shared/language/filters";
import type {
  RenderResult,
  TemplateMode,
  TemplateSyntax,
} from "./shared/language/render";
import {
  checkPublicationNote,
  checkTemplateDefinition,
  checkTemplateDraft,
  lookOf,
  renderStoredPages,
  renderStoredTemplate,
  renderStoredTemplatePages,
  sameTemplateContent,
} from "./shared/store/content";
import type {
  CheckedDefinition,
  DocumentLook,
  RenderStoredOptions,
  StoredPage,
} from "./shared/store/content";
import { DocTemplateStoreError } from "./shared/store/store-error";
import type {
  DocTemplateRefusal,
  DocTemplateStoreErrorCode,
  DocTemplateStoreReason,
} from "./shared/store/store-error";
import { DOC_TEMPLATE_TEXTS } from "./shared/texts/texts";
import type { DocTemplateTexts } from "./shared/texts/texts";
import {
  createVerificationCode,
  formatVerificationCode,
  isVerificationCode,
  normalizeVerificationCode,
  VERIFICATION_CODE_ALPHABET,
  VERIFICATION_CODE_LENGTH,
} from "./shared/verification/verification-code";
import type { VerificationCodeOptions } from "./shared/verification/verification-code";
import type {
  FormItem,
  FormLayout,
  FormOffsets,
  FormSheet,
  FormWarning,
  RenderedForm,
} from "./types/form";
import type {
  StoredTemplate,
  TemplateContent,
  TemplateDefinition,
  TemplateDraftPatch,
  TemplateLayout,
  TemplateRevision,
} from "./types/store";

export {
  applyChoices,
  DEFAULT_DOCUMENT_CHOICE_RULES,
  DOCUMENT_CHOICES,
  DOCUMENT_NOTE_LENGTH,
  isOffered,
  rulesInUse,
  shownChoices,
  BUILTIN_FILTER_NAMES,
  callListTemplate,
  checkPublicationNote,
  checkTemplateDefinition,
  checkTemplateDraft,
  compileTemplate,
  createDocument,
  createVerificationCode,
  DOC_TEMPLATE_TEXTS,
  DocTemplateStoreError,
  escapeHtml,
  FOOTER_PARTIAL,
  formatVerificationCode,
  formTemplateFields,
  isVerificationCode,
  LETTERHEAD_PARTIAL,
  normalizeVerificationCode,
  PAYMENT_PARTIAL,
  promissoryNoteFormTemplate,
  renderDocument,
  lookOf,
  renderDocumentPages,
  renderStoredForm,
  renderStoredPages,
  renderStoredTemplate,
  renderStoredTemplatePages,
  renderTemplate,
  sameTemplateContent,
  stockLabelFormTemplate,
  TemplateError,
  templateFields,
  VERIFICATION_CODE_ALPHABET,
  VERIFICATION_CODE_LENGTH,
};
export type {
  DocumentChoice,
  DocumentChoiceRule,
  DocumentChoiceRules,
  DocumentChoices,
  CallListOptions,
  ChartData,
  ChartKind,
  ChartSeries,
  CheckedDefinition,
  CompiledTemplate,
  CompileOptions,
  DocTemplateRefusal,
  DocTemplateStoreErrorCode,
  DocTemplateStoreReason,
  DocTemplateTexts,
  DocumentOptions,
  FormItem,
  FormLabelStock,
  FormLayout,
  FormOffsets,
  FormSheet,
  FormTemplateDefinition,
  FormWarning,
  CompanyBankAccount,
  PaidCompany,
  PrintableDocument,
  RenderDocumentOptions,
  RenderedDocument,
  RenderedForm,
  RenderFormOptions,
  DocumentLook,
  RenderOptions,
  RenderResult,
  RenderStoredOptions,
  RequiredField,
  StarterOptions,
  StoredPage,
  StoredTemplate,
  TemplateContent,
  TemplateDefinition,
  TemplateDraftPatch,
  TemplateErrorCode,
  TemplateErrorDetails,
  TemplateFilter,
  TemplateLayout,
  TemplateMode,
  TemplateRevision,
  TemplateSyntax,
  VerificationCodeOptions,
};
