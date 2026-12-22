import { fillText, formatShortcut } from "@handijitcom/app-kit";
import type { Format } from "@handijitcom/app-kit";
import {
  currentPlatform,
  PatternState,
  useShortcuts,
  WriteButton,
} from "@handijitcom/app-kit/react";
import {
  BUILTIN_FILTER_NAMES,
  sameTemplateContent,
} from "@handijitcom/doc-template";
import type {
  CompileOptions,
  StoredTemplate,
  TemplateContent,
  TemplateDraftPatch,
  TemplateRevision,
} from "@handijitcom/doc-template";
import {
  Alert,
  Badge,
  Button,
  Input,
  Select,
  Textarea,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { BadgeTone } from "@handijitcom/ui";
import { PAPERS as THEME_PAPERS } from "@handijitcom/document-theme";
import type { PaperName } from "@handijitcom/document-theme";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactElement } from "react";

import { checkDraft } from "./check-draft";
import { useDocTemplateTexts } from "./texts";

/** A field of the data the user can put into the template, with the words they know it by. */
type TemplateField = { name: string; label: string };

/** What `onSave` gives back: the saved template (the store's `saveDraft`), or its version. */
type SavedDraft = { readonly version: number };

/** Props of `TemplateEditor`. */
type TemplateEditorProps = {
  /** The template from the store (`get`): its draft, and the revision in print. */
  template: StoredTemplate;
  /** The fields of the data this document is printed with (the record definition's), to insert. */
  fields?: readonly TemplateField[];
  /** The document stylesheet for the preview (`readDocumentCss()` of `@handijitcom/print/node`). */
  stylesheet: string;
  /** Data to preview the draft with: a sample record, or the user's own. */
  sample?: Readonly<Record<string, unknown>>;
  /** The program's formats, partials and conditions: the store's `compile` option. */
  compile?: Omit<CompileOptions, "mode" | "syntax" | "texts">;
  /** The company's formatters, for the preview. */
  format?: Format;
  /** The company's today, for a condition with `BUGÜN()` in the preview. */
  today?: string;
  /** The template's revisions (`revisions`), the latest first. */
  revisions?: readonly TemplateRevision[];
  /**
   * Saves the draft (`saveDraft` with the template's version) and returns the saved template,
   * whose `version` publishing right after it uses; the program reloads the template.
   */
  onSave: (
    patch: TemplateDraftPatch
  ) => SavedDraft | Promise<SavedDraft | void> | void;
  /**
   * Publishes the draft (`publish` with `version`), after saving what is not saved yet:
   * `version` is the saved template's when the editor saved first, the template's otherwise.
   */
  onPublish: (
    note: string | null,
    draft: { version: number }
  ) => void | Promise<void>;
  /** The draft back to the revision in print (`discardDraft`); no button without it. */
  onDiscard?: () => void | Promise<void>;
  /** A revision into the draft (`restoreRevision`); no button without it. */
  onRestore?: (revisionId: string) => void | Promise<void>;
  /** The store's refusal of the last save or publication, in the user's words. */
  problem?: string | null;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  testId?: string;
};

const PAPERS = Object.keys(THEME_PAPERS) as PaperName[];
// Stable defaults: the preview is computed again only when something it reads changes.
const NO_FIELDS: readonly TemplateField[] = [];
const NO_SAMPLE: Readonly<Record<string, unknown>> = {};
const NO_COMPILE: NonNullable<TemplateEditorProps["compile"]> = {};
const NO_REVISIONS: readonly TemplateRevision[] = [];
const NO_VALUES: Readonly<Record<string, string>> = {};

/** The draft's parts the editor changes, as the user left them. */
type Edits = {
  source: string;
  css: string;
  paper: PaperName;
  /** The required fields' values (the institution's own text), the empty ones left out. */
  values: Readonly<Record<string, string>>;
};

const editsOf = (template: StoredTemplate): Edits => ({
  source: template.draft.source,
  css: template.draft.css,
  // The editor takes HTML templates, whose paper is one of the theme's; a form has none to choose.
  paper: template.draft.layout.paper as PaperName,
  values: template.draft.values ?? NO_VALUES,
});

/** Whether two sets of values hold the same texts. */
const sameValues = (
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>
): boolean =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([field, value]) => b[field] === value);

/**
 * The template editor (`belge-duzenleyici`): the template's text with its fields and formats
 * a click away, its own CSS and paper, the first error at its line and column as the user
 * types, a preview of the document in a frame that runs nothing, the fields the document
 * cannot be printed without with a box for the institution's own text in each, and the
 * bar of actions on their shortcuts (⌘S save, ⌘↵ publish).
 * The draft and the revision in print stay apart: the badge says which is which, and the
 * revisions list brings an earlier one back into the draft.
 */
const TemplateEditor = ({
  template,
  fields = NO_FIELDS,
  stylesheet,
  sample = NO_SAMPLE,
  compile = NO_COMPILE,
  format,
  today,
  revisions = NO_REVISIONS,
  onSave,
  onPublish,
  onDiscard,
  onRestore,
  problem = null,
  isLoading = false,
  error = null,
  onRetry,
  testId,
}: TemplateEditorProps): ReactElement => {
  const texts = useDocTemplateTexts();
  const words = texts.editor;
  const platform = currentPlatform();
  const id = useId();
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef<number | null>(null);
  const [edits, setEdits] = useState<Edits>(() => editsOf(template));
  const [note, setNote] = useState("");
  // A template the store wrote again (another one, or a new version after a save or a
  // restore) starts the edits over.
  const written = `${template.id}:${String(template.version)}`;
  const [seen, setSeen] = useState(written);
  if (seen !== written) {
    setSeen(written);
    setEdits(editsOf(template));
  }
  useLayoutEffect(() => {
    const at = cursor.current;
    const field = sourceRef.current;
    if (at === null || field === null) return;
    cursor.current = null;
    field.focus();
    field.setSelectionRange(at, at);
  });

  const content: TemplateContent = useMemo(
    () => ({
      ...template.draft,
      source: edits.source,
      css: edits.css,
      layout: { ...template.draft.layout, paper: edits.paper },
      values: edits.values,
    }),
    [template.draft, edits]
  );
  const isDirty = !sameTemplateContent(content, template.draft);
  const check = useMemo(
    () =>
      checkDraft(content, {
        name: template.name,
        stylesheet,
        sample,
        compile,
        texts,
        format,
        today,
      }),
    [content, template.name, stylesheet, sample, compile, texts, format, today]
  );

  // The values go only when they changed: a draft's other parts save as they always did.
  const patch = (): TemplateDraftPatch => ({
    source: edits.source,
    css: edits.css,
    paper: edits.paper,
    ...(sameValues(edits.values, template.draft.values ?? NO_VALUES)
      ? {}
      : { values: edits.values }),
  });
  // The buttons and the shortcuts are off while there is nothing to do, so each action runs
  // only when it can.
  const save = (): void => {
    void onSave(patch());
  };
  const canPublish =
    check.error === null && (isDirty || template.hasUnpublishedChanges);
  // Saving moves the template's version: publishing right after it goes with the saved one,
  // or the store's lock would refuse the version this render was given.
  const publish = async (): Promise<void> => {
    const saved = isDirty ? await onSave(patch()) : undefined;
    const version =
      typeof saved === "object" && saved !== null
        ? saved.version
        : template.version;
    const text = note.trim();
    await onPublish(text === "" ? null : text, { version });
    setNote("");
  };
  const canDiscard =
    onDiscard !== undefined &&
    template.published !== null &&
    (isDirty || template.hasUnpublishedChanges);
  const discard = (): void => {
    void (onDiscard as NonNullable<typeof onDiscard>)();
  };
  const onKeyDown = useShortcuts([
    { shortcut: "Mod+S", run: save, isEnabled: isDirty },
    { shortcut: "Mod+Enter", run: () => void publish(), isEnabled: canPublish },
  ]);

  /** A required field's value as the user types it; an empty one is no value. */
  const setValue = (field: string, value: string): void => {
    setEdits((current) => {
      const values = Object.fromEntries(
        Object.entries(current.values).filter(([name]) => name !== field)
      );
      if (value !== "") values[field] = value;
      return { ...current, values };
    });
  };

  /** Puts a text at the cursor of the template, or at its end, and the cursor after it. */
  const insert = (text: string): void => {
    const field = sourceRef.current as HTMLTextAreaElement;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    cursor.current = start + text.length;
    setEdits((current) => ({
      ...current,
      source: current.source.slice(0, start) + text + current.source.slice(end),
    }));
  };
  const goToError = (): void => {
    const field = sourceRef.current as HTMLTextAreaElement;
    cursor.current = (check.error as { offset: number }).offset;
    field.focus();
    field.setSelectionRange(cursor.current, cursor.current);
  };

  const status: { label: string; tone: BadgeTone } =
    template.published === null
      ? { label: words.neverPublished, tone: "neutral" }
      : isDirty || template.hasUnpublishedChanges
        ? { label: words.unpublished, tone: "warning" }
        : {
            label: fillText(words.published, {
              revision: template.published.revisionNo,
            }),
            tone: "info",
          };
  const paperOptions = PAPERS.map((paper) => ({
    value: paper as string,
    label: words.papers[paper],
  }));
  const key = (shortcut: string) => (
    <kbd className="hd-template-editor__key">
      {formatShortcut(shortcut, platform)}
    </kbd>
  );

  return (
    <PatternState isLoading={isLoading} error={error} onRetry={onRetry}>
      <div
        className="hd-template-editor"
        data-testid={testId}
        onKeyDown={onKeyDown}
      >
        <header className="hd-template-editor__header">
          <h2 className="hd-template-editor__title">{template.name}</h2>
          <Badge tone="neutral">{words.draft}</Badge>
          <Badge tone={status.tone}>{status.label}</Badge>
        </header>
        <div className="hd-template-editor__body">
          <section className="hd-template-editor__edit">
            <label
              className="hd-template-editor__label"
              htmlFor={`${id}-source`}
            >
              {words.source}
            </label>
            <Textarea
              id={`${id}-source`}
              ref={sourceRef}
              className="hd-template-editor__source"
              spellCheck={false}
              rows={18}
              value={edits.source}
              aria-invalid={check.error !== null || undefined}
              onChange={(event) =>
                setEdits({ ...edits, source: event.target.value })
              }
            />
            {check.error !== null && (
              <Alert
                tone="danger"
                action={
                  check.error.partial === null ? (
                    <Button
                      type="button"
                      variant={UIVariant.GHOST}
                      size={UISize.SMALL}
                      onClick={goToError}
                    >
                      {words.goToError}
                    </Button>
                  ) : undefined
                }
              >
                {check.error.message}
              </Alert>
            )}
            {fields.length > 0 && (
              <div
                className="hd-template-editor__chips"
                role="group"
                aria-label={words.fields}
              >
                <span className="hd-template-editor__label">
                  {words.fields}
                </span>
                {fields.map((field) => (
                  <Button
                    type="button"
                    key={field.name}
                    variant={UIVariant.SECONDARY}
                    size={UISize.SMALL}
                    aria-label={fillText(words.insert, { name: field.label })}
                    onClick={() => insert(`{{${field.name}}}`)}
                  >
                    {field.label}
                  </Button>
                ))}
              </div>
            )}
            <div
              className="hd-template-editor__chips"
              role="group"
              aria-label={words.formats}
            >
              <span className="hd-template-editor__label">{words.formats}</span>
              {BUILTIN_FILTER_NAMES.map((name) => (
                <Button
                  type="button"
                  key={name}
                  variant={UIVariant.GHOST}
                  size={UISize.SMALL}
                  aria-label={fillText(words.insert, { name })}
                  onClick={() => insert(` | ${name}`)}
                >
                  <code className="hd-template-editor__code">{name}</code>
                </Button>
              ))}
            </div>
            <div className="hd-template-editor__row">
              <Select
                label={words.paper}
                placeholder={words.paper}
                options={paperOptions}
                value={edits.paper}
                onChange={(value) =>
                  setEdits({ ...edits, paper: value as PaperName })
                }
              />
            </div>
            <label className="hd-template-editor__label" htmlFor={`${id}-css`}>
              {words.css}
            </label>
            <Textarea
              id={`${id}-css`}
              className="hd-template-editor__source"
              spellCheck={false}
              rows={4}
              value={edits.css}
              onChange={(event) =>
                setEdits({ ...edits, css: event.target.value })
              }
            />
            {content.required.length > 0 && (
              <div className="hd-template-editor__required">
                <span className="hd-template-editor__label">
                  {words.required}
                </span>
                <ul>
                  {content.required.map((field, index) => (
                    <li key={field.field}>
                      <label
                        className="hd-template-editor__label"
                        htmlFor={`${id}-value-${String(index)}`}
                      >
                        {field.label}
                      </label>{" "}
                      <code className="hd-template-editor__code">{`{{${field.field}}}`}</code>
                      <Textarea
                        id={`${id}-value-${String(index)}`}
                        className="hd-template-editor__value"
                        rows={4}
                        value={edits.values[field.field] ?? ""}
                        onChange={(event) =>
                          setValue(field.field, event.target.value)
                        }
                      />
                    </li>
                  ))}
                </ul>
                <p className="hd-template-editor__hint">{words.requiredHint}</p>
                <p className="hd-template-editor__hint">
                  {words.requiredValueHint}
                </p>
              </div>
            )}
          </section>
          <section
            className="hd-template-editor__preview"
            aria-label={words.preview}
          >
            <span className="hd-template-editor__label">{words.preview}</span>
            {check.requiredEmpty !== null && (
              <Alert tone="warning">{check.requiredEmpty.message}</Alert>
            )}
            {check.html !== null && (
              <iframe
                className="hd-template-editor__frame"
                title={fillText(words.previewTitle, { name: template.name })}
                sandbox=""
                srcDoc={check.html}
              />
            )}
            {check.missing.length > 0 && (
              <p className="hd-template-editor__hint">
                {fillText(words.missing, { fields: check.missing.join(", ") })}
              </p>
            )}
            <div className="hd-template-editor__revisions">
              <span className="hd-template-editor__label">
                {words.revisions}
              </span>
              {revisions.length === 0 ? (
                <p className="hd-template-editor__hint">{words.noRevisions}</p>
              ) : (
                <ol>
                  {revisions.map((revision) => (
                    <li
                      key={revision.id}
                      className="hd-template-editor__revision"
                    >
                      <span>
                        {fillText(words.revision, {
                          revision: revision.revisionNo,
                          date:
                            format === undefined
                              ? revision.publishedAt.slice(0, 10)
                              : format.formatDateTime(revision.publishedAt),
                        })}
                        {revision.note !== null && (
                          <span className="hd-template-editor__hint">
                            {" "}
                            · {revision.note}
                          </span>
                        )}
                      </span>
                      {onRestore !== undefined && (
                        <WriteButton
                          type="button"
                          variant={UIVariant.GHOST}
                          size={UISize.SMALL}
                          onClick={() => void onRestore(revision.id)}
                        >
                          {words.restore}
                        </WriteButton>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        </div>
        {problem !== null && <Alert tone="danger">{problem}</Alert>}
        <div className="hd-template-editor__actions" role="group">
          <label className="hd-template-editor__label" htmlFor={`${id}-note`}>
            {words.note}
          </label>
          <Input
            id={`${id}-note`}
            className="hd-template-editor__note"
            size="sm"
            value={note}
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
          />
          {onDiscard !== undefined && (
            <WriteButton
              type="button"
              variant={UIVariant.GHOST}
              size={UISize.SMALL}
              disabled={!canDiscard}
              onClick={discard}
            >
              {words.discard}
            </WriteButton>
          )}
          <WriteButton
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            disabled={!isDirty}
            onClick={save}
          >
            {words.save}
            {key("Mod+S")}
          </WriteButton>
          <WriteButton
            type="button"
            variant={UIVariant.PRIMARY}
            size={UISize.SMALL}
            disabled={!canPublish}
            onClick={() => void publish()}
          >
            {words.publish}
            {key("Mod+Enter")}
          </WriteButton>
        </div>
      </div>
    </PatternState>
  );
};

export type { SavedDraft, TemplateEditorProps, TemplateField };
export { TemplateEditor };
