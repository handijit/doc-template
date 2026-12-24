import type { TextOverrides } from "@handijitcom/app-kit";
import { fillText, mergeTexts } from "@handijitcom/app-kit";
import type { Row } from "@handijitcom/data";
import { createStore } from "@handijitcom/data/sqlite";
import type { DataContext, SqlValue } from "@handijitcom/data/sqlite";

import {
  checkPublicationNote,
  checkTemplateDefinition,
  checkTemplateDraft,
  compileTemplate,
  DOC_TEMPLATE_TEXTS,
  DocTemplateStoreError,
  formTemplateFields,
  TemplateError,
  renderStoredForm,
  renderStoredPages,
  renderStoredTemplate,
  renderStoredTemplatePages,
  sameTemplateContent,
} from "@handijitcom/doc-template";
import type {
  CompileOptions,
  DocTemplateRefusal,
  DocTemplateTexts,
  DocumentLook,
  RenderedDocument,
  RenderedForm,
  RenderFormOptions,
  RenderStoredOptions,
  StoredTemplate,
  TemplateContent,
  TemplateDefinition,
  TemplateDraftPatch,
  TemplateRevision,
} from "@handijitcom/doc-template";

import { DOC_TEMPLATE_TABLES } from "./tables";

/** Options of `createDocTemplateStore`. */
type DocTemplateStoreOptions = {
  /** The program's words over `DOC_TEMPLATE_TEXTS` (the refusals, a template's errors). */
  texts?: TextOverrides<DocTemplateTexts>;
  /**
   * What a template may use, checked when it is published: the program's own formats,
   * partials and the fields its conditions read. The same options print it.
   */
  compile?: Omit<CompileOptions, "mode" | "syntax" | "texts">;
};

/** A published revision and the template it belongs to, after `publish`. */
type Publication = { template: StoredTemplate; revision: TemplateRevision };

/** A page of `renderRevisionPages`: its data and the revision it is printed with. */
type RevisionPage = {
  readonly revisionId: string;
  readonly data: Readonly<Record<string, unknown>>;
  /** The look the document was kept with; the options' stylesheet and today's paper without one. */
  readonly look?: DocumentLook | undefined;
};

/** The template store over the program's database (the data process). */
type DocTemplateStore = {
  /**
   * Adds the program's templates that are missing (by key), each published as revision 1, and
   * lays a definition's required fields over a built-in template already there (a template
   * the user changed keeps its text). Idempotent: run it at every start. The keys added.
   */
  install: (definitions: readonly TemplateDefinition[]) => string[];
  /** A template of the user's own (a letter): a draft, not published yet. */
  create: (definition: TemplateDefinition) => StoredTemplate;
  /** The live templates, by name; of one kind when given. */
  list: (filter?: { kind?: string }) => StoredTemplate[];
  /** A live template by id or key; `NOT_FOUND` otherwise. */
  get: (idOrKey: string) => StoredTemplate;
  /**
   * Changes the draft under the optimistic lock. A draft may hold a template that does not
   * compile yet; publishing checks it. A built-in template's required fields stay required.
   * The required fields' `values` (the institution's own text) are published with the
   * draft and printed under the caller's data.
   */
  saveDraft: (
    id: string,
    version: number,
    patch: TemplateDraftPatch
  ) => StoredTemplate;
  /** The draft back to the revision in print. */
  discardDraft: (id: string, version: number) => StoredTemplate;
  /** An earlier revision into the draft, to publish again (or change first). */
  restoreRevision: (
    id: string,
    version: number,
    revisionId: string
  ) => StoredTemplate;
  /**
   * Publishes the draft as the next revision. It must compile (the language's `TemplateError`
   * otherwise; a form's layout was checked when it was saved), keep every required field in the
   * text or the form (`REQUIRED_FIELD_REMOVED`) and differ
   * from the revision in print (`NO_CHANGES`). `version` is the one the user saw.
   */
  publish: (
    id: string,
    version: number,
    options?: { note?: string | null }
  ) => Publication;
  /** The template's revisions, the latest first. */
  revisions: (id: string) => TemplateRevision[];
  /** A revision by id (the one a document was printed with). */
  revision: (revisionId: string) => TemplateRevision;
  /** The revision in print of a template, by key or id; `NOT_PUBLISHED` before the first. */
  published: (idOrKey: string) => TemplateRevision;
  /** Prints the revision in print with the data; the document carries the revision's id. */
  render: (
    idOrKey: string,
    data: Readonly<Record<string, unknown>>,
    options: RenderStoredOptions
  ) => RenderedDocument & { revisionId: string };
  /** Prints the revision in print once per record, each on a page of its own. */
  renderPages: (
    idOrKey: string,
    records: readonly Readonly<Record<string, unknown>>[],
    options: RenderStoredOptions
  ) => RenderedDocument & { revisionId: string };
  /** Prints the given revision with the data (a document kept as it was first printed). */
  renderRevision: (
    revisionId: string,
    data: Readonly<Record<string, unknown>>,
    options: RenderStoredOptions
  ) => RenderedDocument & { revisionId: string };
  /**
   * Prints each page with its own revision, as one document on the first page's paper;
   * `revisionId` is `null` when the pages have more than one.
   */
  renderRevisionPages: (
    pages: readonly RevisionPage[],
    options: RenderStoredOptions
  ) => RenderedDocument & { revisionId: string | null };
  /**
   * Fills the revision in print of a pre-printed form (a cheque leaf, a note, a label) with the
   * data, aligned by the printer's calibration the program saved for the form (`offsets`); the
   * page carries the revision's id. A `TypeError` for an HTML template.
   */
  renderForm: (
    idOrKey: string,
    data: Readonly<Record<string, string>>,
    options: Omit<RenderFormOptions, "texts">
  ) => RenderedForm & { revisionId: string };
  /** Removes a template of the user's own (soft delete; its revisions stay); `WRONG_STATUS` (`BUILTIN`) for the program's. */
  remove: (id: string, version: number) => void;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** A JSON column's value as read (data writes JSON text). */
const json = <T>(value: unknown): T => JSON.parse(value as string) as T;

/** A content as the store reads it: its values always there (`{}` when none). */
type StoredContent = TemplateContent & {
  values: Readonly<Record<string, string>>;
};

const draftOf = (row: Row): StoredContent => ({
  source: row.draft_source as string,
  css: row.draft_css as string,
  layout: json(row.draft_layout),
  required: json(row.draft_required),
  values: json(row.draft_values),
});

const revisionContentOf = (row: Row): StoredContent => ({
  source: row.source as string,
  css: row.css as string,
  layout: json(row.layout),
  required: json(row.required),
  values: json(row.field_values),
});

/** The values of the required fields only. */
const requiredValues = (
  values: Readonly<Record<string, string>>,
  required: TemplateContent["required"]
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values).filter(([field]) =>
      required.some((each) => each.field === field)
    )
  );

/** The required fields of both, each once, `a`'s first. */
const unionRequired = (
  a: TemplateContent["required"],
  b: TemplateContent["required"]
): TemplateContent["required"] => [
  ...a,
  ...b.filter((each) => !a.some((other) => other.field === each.field)),
];

/**
 * The template store over the host's data context (`createDataContext` of
 * `@handijitcom/data/sqlite`; `migrateDocTemplateSchema` must have run). Every write goes
 * through data's record store: journaled, so the program's undo reverts a saved draft.
 */
const createDocTemplateStore = (
  data: DataContext,
  options: DocTemplateStoreOptions = {}
): DocTemplateStore => {
  const texts = mergeTexts(DOC_TEMPLATE_TEXTS, options.texts);
  const compileOptions: CompileOptions = {
    ...options.compile,
    texts,
  };
  const templates = createStore<Row>(data, DOC_TEMPLATE_TABLES.template);
  const revisionStore = createStore<Row>(data, DOC_TEMPLATE_TABLES.revision);
  const tx = <T>(work: () => T): T => data.transaction(work);
  const all = (sql: string, ...params: SqlValue[]): Row[] =>
    data.db.prepare(sql).all(...params) as Row[];
  const fail = (
    reason: DocTemplateRefusal,
    values: Readonly<Record<string, string | number>> = {}
  ): never => {
    throw new DocTemplateStoreError(
      fillText(texts.store[reason], values),
      reason,
      {
        details: values,
      }
    );
  };
  // What the language refuses (a template that does not compile, a required field left empty
  // at print) reaches the program as the store's own `INVALID`, with its line and column.
  const refusing = <T>(work: () => T): T => {
    try {
      return work();
    } catch (error) {
      if (error instanceof TemplateError)
        throw DocTemplateStoreError.fromTemplateError(error);
      throw error;
    }
  };

  const latestRow = (templateId: string): Row | undefined =>
    all(
      `SELECT * FROM doctemplate_revision WHERE template_id = ?
        ORDER BY revision_no DESC, created_at DESC, id DESC LIMIT 1`,
      templateId
    )[0];

  const toStored = (row: Row): StoredTemplate => {
    const draft = draftOf(row);
    const latest = latestRow(row.id as string);
    return {
      id: row.id as string,
      version: row.version as number,
      key: row.key as string,
      name: row.name as string,
      kind: row.kind as string,
      builtin: row.builtin === 1,
      draft,
      published:
        latest === undefined
          ? null
          : {
              id: latest.id as string,
              revisionNo: latest.revision_no as number,
              publishedAt: latest.created_at as string,
            },
      hasUnpublishedChanges:
        latest === undefined ||
        !sameTemplateContent(draft, revisionContentOf(latest)),
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  };

  const toRevision = (row: Row, key: string): TemplateRevision => ({
    id: row.id as string,
    templateId: row.template_id as string,
    key,
    revisionNo: row.revision_no as number,
    content: revisionContentOf(row),
    note: row.note as string | null,
    publishedAt: row.created_at as string,
    publishedBy: row.published_by as string | null,
  });

  // A key may itself look like a UUID (`[a-z0-9._-]`): an id is tried first, then the key.
  const findRow = (idOrKey: string): Row => {
    const live = (column: "id" | "key"): Row | undefined =>
      all(
        `SELECT * FROM doctemplate_template WHERE ${column} = ? AND deleted_at IS NULL`,
        idOrKey
      )[0];
    return (
      (UUID.test(idOrKey) ? live("id") : undefined) ??
      live("key") ??
      fail("NOT_FOUND", { key: idOrKey })
    );
  };

  const insertTemplate = (
    definition: TemplateDefinition,
    builtin: boolean
  ): Row => {
    const { key, name, kind, content } = checkTemplateDefinition(
      texts,
      definition
    );
    if (
      all(
        "SELECT id FROM doctemplate_template WHERE key = ? AND deleted_at IS NULL",
        key
      ).length > 0
    )
      fail("KEY_TAKEN", { key });
    return templates.insert({
      key,
      name,
      kind,
      builtin,
      draft_source: content.source,
      draft_css: content.css,
      draft_layout: content.layout,
      draft_required: content.required,
      draft_values: {},
    });
  };

  /** Writes a draft content (and a name) under the lock. */
  const writeDraft = (
    row: Row,
    version: number,
    name: string,
    content: TemplateContent
  ): StoredTemplate => {
    // The program's required fields stay required, whatever the draft brings.
    const required =
      row.builtin === 1
        ? unionRequired(draftOf(row).required, content.required)
        : content.required;
    return toStored(
      templates.update(row.id as string, version, {
        name,
        draft_source: content.source,
        draft_css: content.css,
        draft_layout: content.layout,
        draft_required: required,
        // A content checked over a stored one, or a revision's: its values are always there.
        draft_values: requiredValues(
          content.values as Readonly<Record<string, string>>,
          required
        ),
      })
    );
  };

  const publishRow = (
    row: Row,
    version: number,
    note: unknown
  ): Publication => {
    const checkedNote = checkPublicationNote(texts, note);
    // The lock: an empty patch writes nothing but refuses a stale version.
    const current = templates.update(row.id as string, version, {});
    const draft = draftOf(current);
    const latest = latestRow(current.id as string);
    if (
      latest !== undefined &&
      sameTemplateContent(draft, revisionContentOf(latest))
    )
      fail("NO_CHANGES", { name: current.name as string });
    const fields = fieldsOf(draft);
    for (const { field, label } of draft.required)
      if (!fields.includes(field))
        fail("REQUIRED_FIELD_REMOVED", { label, field });
    const number =
      latest === undefined ? 1 : (latest.revision_no as number) + 1;
    const inserted = revisionStore.insert({
      template_id: current.id,
      revision_no: number,
      revision_key: `${current.id as string}:${String(number)}`,
      source: draft.source,
      css: draft.css,
      layout: draft.layout,
      required: draft.required,
      field_values: draft.values,
      note: checkedNote,
      published_by: data.actor(),
    });
    return {
      template: toStored(current),
      revision: toRevision(inserted, current.key as string),
    };
  };

  const publishedRow = (idOrKey: string): { row: Row; latest: Row } => {
    const row = findRow(idOrKey);
    const latest = latestRow(row.id as string);
    return latest === undefined
      ? fail("NOT_PUBLISHED", { name: row.name as string })
      : { row, latest };
  };

  /** The fields a content prints: its template's, or its form's. */
  const fieldsOf = (content: StoredContent): readonly string[] =>
    content.layout.form === undefined
      ? refusing(() => compileTemplate(content.source, compileOptions).fields)
      : formTemplateFields(content.layout.form);

  /**
   * Whether a built-in template is still the program's own: no draft of the user's waiting, and
   * every publication after the install's first one a program update's (its note).
   */
  const isProgramOwn = (row: Row, latest: Row): boolean =>
    sameTemplateContent(draftOf(row), revisionContentOf(latest)) &&
    all(
      "SELECT note FROM doctemplate_revision WHERE template_id = ? AND revision_no > 1",
      row.id as string
    ).every((revision) => revision.note === texts.publication.programUpdate);

  const revisionOf = (revisionId: string): TemplateRevision => {
    const [row] = all(
      `SELECT r.*, t.key AS template_key FROM doctemplate_revision r
         JOIN doctemplate_template t ON t.id = r.template_id
        WHERE r.id = ?`,
      revisionId
    );
    return row === undefined
      ? fail("NOT_FOUND", { key: revisionId })
      : toRevision(row, row.template_key as string);
  };

  return {
    install: (definitions) =>
      tx(() => {
        const installed: string[] = [];
        for (const definition of definitions) {
          const existing = all(
            "SELECT * FROM doctemplate_template WHERE key = ? AND deleted_at IS NULL",
            String(definition.key)
          )[0];
          if (existing === undefined) {
            const row = insertTemplate(definition, true);
            publishRow(row, row.version as number, null);
            installed.push(row.key as string);
            continue;
          }
          if (existing.builtin !== 1) continue;
          const { name, content } = checkTemplateDefinition(texts, definition);
          const draft = draftOf(existing);
          const required = unionRequired(draft.required, content.required);
          const latest = latestRow(existing.id as string);
          const shipped: StoredContent = {
            ...content,
            required,
            values: { ...draft.values, ...content.values },
          };
          // A template the user never changed takes the program's new text (a fix reaches the
          // files already installed), published with the program's note; a required field its
          // text does not print yet is laid over the draft instead, as for a changed one.
          if (
            latest !== undefined &&
            isProgramOwn(existing, latest) &&
            required.every(({ field }) => fieldsOf(shipped).includes(field))
          ) {
            if (!sameTemplateContent(shipped, revisionContentOf(latest))) {
              const written = writeDraft(
                existing,
                existing.version as number,
                name,
                shipped
              );
              publishRow(
                findRow(written.id),
                written.version,
                texts.publication.programUpdate
              );
            } else if (name !== existing.name)
              templates.update(
                existing.id as string,
                existing.version as number,
                { name }
              );
            continue;
          }
          if (required.length !== draft.required.length)
            templates.update(
              existing.id as string,
              existing.version as number,
              {
                draft_required: required,
              }
            );
        }
        return installed;
      }),
    create: (definition) =>
      tx(() => toStored(insertTemplate(definition, false))),
    list: (filter = {}) => {
      const rows =
        filter.kind === undefined
          ? all(
              "SELECT * FROM doctemplate_template WHERE deleted_at IS NULL ORDER BY name, id"
            )
          : all(
              "SELECT * FROM doctemplate_template WHERE kind = ? AND deleted_at IS NULL ORDER BY name, id",
              filter.kind
            );
      return rows.map(toStored);
    },
    get: (idOrKey) => toStored(findRow(idOrKey)),
    saveDraft: (id, version, patch) =>
      tx(() => {
        const row = findRow(id);
        const { name, content } = checkTemplateDraft(
          texts,
          { name: row.name as string, content: draftOf(row) },
          patch
        );
        return writeDraft(row, version, name, content);
      }),
    discardDraft: (id, version) =>
      tx(() => {
        const { row, latest } = publishedRow(id);
        return writeDraft(
          row,
          version,
          row.name as string,
          revisionContentOf(latest)
        );
      }),
    restoreRevision: (id, version, revisionId) =>
      tx(() => {
        const row = findRow(id);
        const revision = revisionStore.get(revisionId);
        if (revision === undefined || revision.template_id !== row.id)
          fail("NOT_FOUND", { key: revisionId });
        return writeDraft(
          row,
          version,
          row.name as string,
          revisionContentOf(revision as Row)
        );
      }),
    publish: (id, version, publishOptions = {}) =>
      tx(() => publishRow(findRow(id), version, publishOptions.note)),
    revisions: (id) => {
      const row = findRow(id);
      return all(
        `SELECT * FROM doctemplate_revision WHERE template_id = ?
          ORDER BY revision_no DESC, created_at DESC, id DESC`,
        row.id as string
      ).map((revision) => toRevision(revision, row.key as string));
    },
    revision: revisionOf,
    published: (idOrKey) => {
      const { row, latest } = publishedRow(idOrKey);
      return toRevision(latest, row.key as string);
    },
    render: (idOrKey, values, renderOptions) => {
      const { latest } = publishedRow(idOrKey);
      const stored = { content: revisionContentOf(latest) };
      return {
        ...refusing(() =>
          renderStoredTemplate(stored, values, {
            ...compileOptions,
            ...renderOptions,
          })
        ),
        revisionId: latest.id as string,
      };
    },
    renderPages: (idOrKey, records, renderOptions) => {
      const { latest } = publishedRow(idOrKey);
      const stored = { content: revisionContentOf(latest) };
      return {
        ...refusing(() =>
          renderStoredTemplatePages(stored, records, {
            ...compileOptions,
            ...renderOptions,
          })
        ),
        revisionId: latest.id as string,
      };
    },
    renderRevision: (revisionId, values, renderOptions) => {
      const stored = revisionOf(revisionId);
      return {
        ...refusing(() =>
          renderStoredTemplate(stored, values, {
            ...compileOptions,
            ...renderOptions,
          })
        ),
        revisionId,
      };
    },
    renderRevisionPages: (pages, renderOptions) => {
      const contents = new Map(
        [...new Set(pages.map((page) => page.revisionId))].map((id) => [
          id,
          revisionOf(id).content,
        ])
      );
      const [only, ...others] = contents.keys();
      return {
        ...refusing(() =>
          renderStoredPages(
            pages.map((page) => ({
              content: contents.get(page.revisionId) as TemplateContent,
              data: page.data,
              look: page.look,
            })),
            { ...compileOptions, ...renderOptions }
          )
        ),
        revisionId: others.length === 0 ? (only as string) : null,
      };
    },
    renderForm: (idOrKey, values, renderOptions) => {
      const { latest } = publishedRow(idOrKey);
      const stored = { content: revisionContentOf(latest) };
      return {
        ...refusing(() =>
          renderStoredForm(stored, values, { ...renderOptions, texts })
        ),
        revisionId: latest.id as string,
      };
    },
    remove: (id, version) =>
      tx(() => {
        const row = findRow(id);
        if (row.builtin === 1) fail("BUILTIN", { name: row.name as string });
        templates.remove(row.id as string, version);
      }),
  };
};

export type {
  DocTemplateStore,
  DocTemplateStoreOptions,
  Publication,
  RevisionPage,
};
export { createDocTemplateStore };
