import type { TextOverrides } from "@handijitcom/app-kit";
import { fillText, mergeTexts } from "@handijitcom/app-kit";
import type { DataTable, JsonValue } from "@handijitcom/data";
import type { DataContext } from "@handijitcom/data/sqlite";
import {
  applyChoices,
  DOC_TEMPLATE_TEXTS,
  DOCUMENT_CHOICES,
  DOCUMENT_NOTE_LENGTH,
  isOffered,
  lookOf,
  rulesInUse,
  shownChoices,
  DocTemplateStoreError,
} from "@handijitcom/doc-template";
import type {
  DocTemplateRefusal,
  DocTemplateTexts,
  DocumentChoice,
  DocumentChoiceRules,
  DocumentChoices,
  DocumentLook,
  PaidCompany,
  TemplateDefinition,
} from "@handijitcom/doc-template";
import type { DocumentCompany } from "@handijitcom/document-theme";

import { createChoiceStore } from "./choices";
import type { Chosen } from "./choices";
import { createPrints, isRecord } from "./prints";
import type { DocTemplateStore, RevisionPage } from "./store";

type Data = Readonly<Record<string, unknown>>;

/** What to print: an output, its record, one of its layouts and the output's own choices. */
type OutputItem = {
  /** The provider's code (`invoice`). */
  readonly output: string;
  /** The record's id. */
  readonly record: string;
  /** One of the provider's layouts by its paper; default the first. */
  readonly layout?: string | undefined;
  /** The output's own choices (a statement's days, a label's kind). */
  readonly params?: Data | undefined;
};

/** An item with its layout and choices settled, as `decorate` receives it. */
type AskedOutput = {
  readonly output: string;
  readonly record: string;
  readonly layout: string;
  readonly params: Data;
};

/**
 * The parts of a file's name, which the program writes as one (app-kit's `outputFileName`):
 * `34-abc-123-is-emri-ie000038`.
 */
type OutputName = {
  /** Whose or what's it is: a plate, a customer, a product. */
  readonly of?: string | null;
  /** The document's own name (`İş emri`). */
  readonly document: string;
  /** Its number, or the days it is of. */
  readonly detail?: string | null;
};

/** A provider's Excel file: its tables (`@handijitcom/data/sheet`), and a name over its `fileName`. */
type OutputSheets = {
  readonly fileName?: string | OutputName;
  readonly tables: readonly DataTable[];
};

/** A record as an Excel file: its name and its tables. */
type OutputFile = OutputSheets & { readonly fileName: string | OutputName };

/**
 * A printed output an engine's module gives: its code, its layouts and the record's data for
 * them. The package knows no record, channel or term: the provider reads them.
 */
type OutputProvider = {
  readonly code: string;
  /** The template of each layout by its paper (`A4`, `A5-landscape`, `receipt-80`), the default first. */
  readonly layouts: Readonly<Record<string, TemplateDefinition>>;
  /**
   * The document's name in the program's words, over its preview and as its file; default the
   * template's. `printed` is the data the document is printed with (a final one's kept data), so
   * the name can say whose it is: `"Fatura F2026000184 · Can Er"`. Documents printed as one with
   * different names take the first with the number of the others (`outputs.merged`).
   */
  readonly title?: (record: string, params: Data, printed: Data) => string;
  /**
   * The parts of its file's name, for the PDF and the Excel file alike; `printed` as in `title`.
   * Absent: the program names the PDF after `title`, and the Excel file has the template's name.
   */
  readonly fileName?: (
    record: string,
    params: Data,
    printed: Data
  ) => OutputName;
  /** The record's data as its templates read it, `company` at its head. */
  readonly data: (
    record: string,
    company: DocumentCompany,
    params: Data,
    layout: string
  ) => Data;
  /**
   * What the company may switch on this document (Ayarlar, ORTAK §15) and what it cannot:
   * `{ signs: "off", phone: "always" }`; `DEFAULT_DOCUMENT_CHOICE_RULES` for the rest. Offer `signs`,
   * `vat` and `photos` only where the law does not want them on it.
   */
  readonly choices?: DocumentChoiceRules;
  /** The record as an Excel file, for an output that has one; always the record as it is now. */
  readonly excel?: (record: string, params: Data) => OutputSheets;
  /**
   * Whether the document is final (an issued invoice, a receipt, a closing, a signed contract):
   * its first printout is then kept, and every later one, on any of the layouts, comes from it
   * (ORTAK §15). `data` must give what every layout reads, whichever is asked first. Absent or
   * `false`: a draft, a list, a label, a statement is printed as the record stands.
   *
   * A text is final too and says which document of the record it is, when the record has more
   * than one: by its choices or layout (an employee of a period, a release slip), or by when it
   * was made final, for a record that can be opened again.
   */
  readonly frozen?: (
    record: string,
    params: Data,
    layout: string
  ) => boolean | string;
  /**
   * What is born after the document was issued, read at every printout and laid over its data
   * field by field: a cancellation's stamp (`{ facts: { stamp }, document: { subtitle } }`), the
   * e-document's number and ETTN. Never the document's own content.
   */
  readonly live?: (record: string, params: Data, layout: string) => Data;
};

/** A document drawn whole elsewhere (a label design of `@handijitcom/barcode`). */
type WholeDocument = {
  readonly title: string;
  /** The parts of its file's name; without them the file is named after `title`. */
  readonly fileName?: OutputName;
  readonly html: string;
  readonly widthMm: number;
  readonly heightMm: number;
};

/** A printable document, for the main process (`printHtmlToPdf`, the preview). */
type PrintedOutput = {
  readonly html: string;
  /** The document's name, when the provider or the whole document words it. */
  readonly title?: string;
  /**
   * The parts of its file's name, when the provider or the whole document gives them. Several
   * records in one file have the document's name and the detail they share, else today's day.
   */
  readonly fileName?: OutputName;
  /** The layout it was printed on; `label-<w>x<h>` for a whole document. */
  readonly paper: string;
  readonly widthMm: number;
  /** Absent on a receipt roll: it prints as long as its content. */
  readonly heightMm?: number;
  readonly missing: readonly string[];
  /** The template revision; `null` for a whole document and for pages of several revisions. */
  readonly revisionId: string | null;
};

/** Options of `createOutputs`. */
type OutputsOptions = {
  /** The context the store was made with. */
  readonly data: DataContext;
  readonly store: DocTemplateStore;
  /** The company at the head of every document, and its bank accounts; read when a document needs it. */
  readonly company: () => PaidCompany;
  /** The document stylesheet (`readDocumentCss()` of `@handijitcom/print/node`). */
  readonly stylesheet: string;
  /**
   * How the program drew the documents it kept before looks were kept (1.8), when its releases tell:
   * all of them had one theme. Without it they take the look of the version that opens the file.
   */
  readonly firstLook?: (today: DocumentLook) => DocumentLook;
  /** The program's words over `DOC_TEMPLATE_TEXTS` (the refusals). */
  readonly texts?: TextOverrides<DocTemplateTexts>;
  /** Adds to every document's data what all templates read (the program's terms); kept with a final document. */
  readonly decorate?: (item: AskedOutput, data: Data) => Data;
  /** A document drawn whole instead of from the output's template; `null` for the template. */
  readonly whole?: (item: OutputItem) => WholeDocument | null;
};

/** Options of a printout. */
type PrintoutOptions = {
  /**
   * `false`: a look before printing. A final document that was not printed yet is drawn as it
   * stands and not kept; a kept one shows its kept copy. Draw it again without this when it goes
   * to the printer or into a PDF. Default `true`.
   */
  readonly keep?: boolean;
};

/** The printed outputs of a program (`createOutputs`). */
type Outputs = {
  /** Adds a provider; a later one of the same code replaces it (a sector's own). */
  readonly register: (provider: OutputProvider) => void;
  /** Installs the templates of every provider registered (the store's `install`): every start, after `register`. The keys added. */
  readonly install: () => string[];
  /** One record as a printable document. A final one's first printout is kept: this writes, unless `keep` is `false`. */
  readonly render: (
    item: OutputItem,
    options?: PrintoutOptions
  ) => PrintedOutput;
  /** Several records of one output on one layout, each on a page of its own. */
  readonly merge: (
    items: readonly OutputItem[],
    options?: PrintoutOptions
  ) => PrintedOutput;
  /** What the company switches on its documents; a final document keeps what it was issued with. */
  readonly choices: {
    readonly get: () => DocumentChoices;
    /** Saves the fields given; `CHOICES_INVALID` for one that cannot be. */
    readonly save: (input: unknown) => DocumentChoices;
    /** The choices at least one registered document offers. */
    readonly offered: () => readonly DocumentChoice[];
  };
  /** The record's Excel file. */
  readonly excel: (item: Omit<OutputItem, "layout">) => OutputFile;
};

/** A day as a file's name has it (`2026-12-28`), by the clock on the wall in Türkiye. */
const DAY = new Intl.DateTimeFormat("sv-SE", {
  dateStyle: "short",
  timeZone: "Europe/Istanbul",
});

/** `live` laid over `base`: objects field by field, anything else replaced. */
const layOver = (base: Data, live: Data): Data => ({
  ...base,
  ...Object.fromEntries(
    Object.entries(live).map(([field, value]) => {
      const under = base[field];
      return [
        field,
        isRecord(value) && isRecord(under) ? layOver(under, value) : value,
      ];
    })
  ),
});

/**
 * The printed outputs of a program over its template store: the providers the modules register,
 * their templates, one record or several as a printable document, and Excel files. A final
 * document is kept as it was first printed (its data, the letterhead with the logo, the template
 * revision of every layout, its look) and printed from that ever after. Plain functions that throw
 * `DocTemplateStoreError`: the engine wraps them in its own operations.
 */
const createOutputs = ({
  data,
  store,
  company,
  stylesheet,
  firstLook = (today) => today,
  texts: textOverrides,
  decorate = (_item, given) => given,
  whole = () => null,
}: OutputsOptions): Outputs => {
  const texts = mergeTexts(DOC_TEMPLATE_TEXTS, textOverrides);
  const providers = new Map<string, OutputProvider>();
  const prints = createPrints(data);
  const choices = createChoiceStore(data);
  const rulesOfAll = (): readonly DocumentChoiceRules[] =>
    [...providers.values()].map(({ choices: rules = {}, layouts }) =>
      rulesInUse(
        rules,
        Object.values(layouts).map(({ source }) => source)
      )
    );
  const shown = (): DocumentChoices =>
    shownChoices(choices.get(), rulesOfAll());

  const refuse = (
    reason: DocTemplateRefusal,
    field: string,
    values: Readonly<Record<string, string>> = {},
    details: Readonly<Record<string, JsonValue>> = {}
  ): never => {
    const message = fillText(texts.store[reason], values);
    throw new DocTemplateStoreError(message, reason, {
      fields: [{ field, message }],
      details: { ...values, ...details },
    });
  };

  const providerOf = (output: string): OutputProvider =>
    providers.get(output) ?? refuse("OUTPUT_UNKNOWN", "output", { output });

  const layoutOf = (
    { code, layouts }: OutputProvider,
    asked: string | undefined
  ): { layout: string; template: TemplateDefinition } => {
    const papers = Object.keys(layouts);
    const layout = asked ?? (papers[0] as string);
    return Object.hasOwn(layouts, layout)
      ? { layout, template: layouts[layout] as TemplateDefinition }
      : refuse(
          "LAYOUT_UNKNOWN",
          "layout",
          { output: code, layout },
          { layouts: papers }
        );
  };

  /** Today's look over every layout of the program's documents. */
  const lookToday = (): DocumentLook =>
    lookOf(
      stylesheet,
      [...providers.values()].flatMap(({ layouts }) =>
        Object.values(layouts).map(
          ({ key }) => store.published(key).content.layout
        )
      )
    );

  /** An item's data and the revision it is printed with: the kept ones of a final document. */
  const pageOf = (
    provider: OutputProvider,
    asked: AskedOutput,
    companyNow: () => PaidCompany,
    isKept: boolean
  ): RevisionPage => {
    const { output, record, layout, params } = asked;
    const template = provider.layouts[layout] as TemplateDefinition;
    const current = (): Data =>
      applyChoices(
        decorate(asked, provider.data(record, companyNow(), params, layout)),
        choices.get(),
        provider.choices
      );
    const over = (base: Data): Data =>
      provider.live === undefined
        ? base
        : layOver(base, provider.live(record, params, layout));
    const final = provider.frozen?.(record, params, layout) ?? false;
    const asItStands = (): RevisionPage => ({
      data: over(current()),
      revisionId: store.published(template.key).id,
    });
    if (final === false) return asItStands();
    const name = { output, record, document: final === true ? "" : final };
    const found = prints.find(name);
    if (found === undefined && !isKept) return asItStands();
    const kept =
      found ??
      prints.keep(name, {
        data: current(),
        revisions: Object.fromEntries(
          Object.entries(provider.layouts).map(([paper, { key }]) => [
            paper,
            store.published(key).id,
          ])
        ),
        look: lookToday(),
      });
    return {
      data: over(kept.data),
      // A layout the program gained after the document was printed: its template's first
      // revision, which never changes either.
      revisionId:
        kept.revisions[layout] ??
        (store.revisions(store.get(template.key).id).at(-1) as { id: string })
          .id,
      look: kept.look,
    };
  };

  /** The company read once per call, and only when a page needs it. */
  const companyOnce = (): (() => PaidCompany) => {
    let read: PaidCompany | undefined;
    return () => (read ??= company());
  };

  /** The name of the documents printed together, or undefined for the template's. */
  const titleOf = (
    provider: OutputProvider,
    items: readonly OutputItem[],
    pages: readonly RevisionPage[]
  ): string | undefined => {
    const { title } = provider;
    if (title === undefined) return undefined;
    const names = items.map(({ record, params = {} }, index) =>
      title(record, params, (pages[index] as RevisionPage).data)
    );
    const first = names[0] as string;
    return names.every((name) => name === first)
      ? first
      : fillText(texts.outputs.merged, {
          title: first,
          count: String(names.length - 1),
        });
  };

  /** The parts of the name of the file they are in, or undefined when the provider gives none. */
  const fileNameOf = (
    { fileName }: OutputProvider,
    items: readonly OutputItem[],
    pages: readonly RevisionPage[]
  ): OutputName | undefined => {
    if (fileName === undefined) return undefined;
    const names = items.map(({ record, params = {} }, index) =>
      fileName(record, params, (pages[index] as RevisionPage).data)
    );
    const first = names[0] as OutputName;
    const isShared = (part: keyof OutputName): boolean =>
      names.every((name) => name[part] === first[part]);
    if (isShared("of") && isShared("document") && isShared("detail"))
      return first;
    return {
      document: first.document,
      detail:
        first.detail && isShared("detail")
          ? first.detail
          : DAY.format(new Date(data.now())),
    };
  };

  /** Prints the items: in one transaction, so a document that cannot be printed is not kept. */
  const print = (
    items: readonly OutputItem[],
    { keep = true }: PrintoutOptions,
    draw: (
      pages: readonly RevisionPage[],
      options: { title: string; stylesheet: string }
    ) => Omit<PrintedOutput, "fileName" | "title" | "paper" | "heightMm"> & {
      readonly heightMm: number | "content";
    }
  ): PrintedOutput =>
    data.transaction(() => {
      const first = items[0] as OutputItem;
      const provider = providerOf(first.output);
      const { layout, template } = layoutOf(provider, first.layout);
      if (
        items.some(
          (item) =>
            item.output !== first.output ||
            layoutOf(provider, item.layout).layout !== layout
        )
      )
        refuse("MERGE_MIXED", "items");
      const companyNow = companyOnce();
      const pages = items.map(({ output, record, params = {} }) =>
        pageOf(provider, { output, record, layout, params }, companyNow, keep)
      );
      const title = titleOf(provider, items, pages);
      const fileName = fileNameOf(provider, items, pages);
      const printed = draw(pages, {
        title: title ?? template.name,
        stylesheet,
      });
      return {
        html: printed.html,
        ...(title === undefined ? {} : { title }),
        ...(fileName === undefined ? {} : { fileName }),
        paper: layout,
        widthMm: printed.widthMm,
        ...(printed.heightMm === "content"
          ? {}
          : { heightMm: printed.heightMm }),
        missing: printed.missing,
        revisionId: printed.revisionId,
      };
    });

  return {
    register: (provider) => {
      if (Object.keys(provider.layouts).length === 0)
        throw new TypeError(`createOutputs: ${provider.code} has no layout`);
      providers.set(provider.code, provider);
    },
    install: () => {
      const added = store.install(
        [...providers.values()].flatMap((provider) =>
          Object.values(provider.layouts)
        )
      );
      prints.keepFirstLook(() => firstLook(lookToday()));
      return added;
    },
    render: (item, how = {}) => {
      providerOf(item.output);
      const drawn = whole(item);
      if (drawn !== null)
        return {
          html: drawn.html,
          title: drawn.title,
          ...(drawn.fileName === undefined ? {} : { fileName: drawn.fileName }),
          paper: `label-${String(drawn.widthMm)}x${String(drawn.heightMm)}`,
          widthMm: drawn.widthMm,
          heightMm: drawn.heightMm,
          missing: [],
          revisionId: null,
        };
      return print([item], how, ([page], options) => {
        const { revisionId, data: values, look } = page as RevisionPage;
        return store.renderRevision(revisionId, values, {
          ...options,
          ...look,
        });
      });
    },
    merge: (items, how = {}) => {
      if (items.length === 0)
        throw new TypeError("createOutputs: merge needs at least one item");
      return print(items, how, store.renderRevisionPages);
    },
    choices: {
      get: shown,
      save: (input) => {
        const isValid =
          isRecord(input) &&
          Object.entries(input).every(([field, value]) =>
            field === "note"
              ? typeof value === "string" &&
                value.trim().length <= DOCUMENT_NOTE_LENGTH
              : DOCUMENT_CHOICES.includes(field as DocumentChoice) &&
                typeof value === "boolean"
          );
        if (!isValid)
          return refuse("CHOICES_INVALID", "note", {
            length: String(DOCUMENT_NOTE_LENGTH),
          });
        const before = shown();
        // What the company did not touch stays each document's own to say.
        const changed = Object.entries(input).filter(
          ([field, value]) => value !== before[field as DocumentChoice]
        );
        const chosen: Chosen = {
          ...choices.get(),
          ...Object.fromEntries(changed),
        };
        choices.save(
          chosen.note === undefined
            ? chosen
            : { ...chosen, note: chosen.note.trim() }
        );
        return shown();
      },
      offered: () =>
        DOCUMENT_CHOICES.filter((choice) =>
          rulesOfAll().some((rules) => isOffered(rules, choice))
        ),
    },
    excel: ({ output, record, params = {} }) => {
      const provider = providerOf(output);
      if (provider.excel === undefined)
        return refuse("EXCEL_UNKNOWN", "output", { output });
      const file = provider.excel(record, params);
      if (file.fileName !== undefined)
        return { ...file, fileName: file.fileName };
      const { layout, template } = layoutOf(provider, undefined);
      if (provider.fileName === undefined)
        return { ...file, fileName: { document: template.name } };
      // Named from what the PDF is named from; a look, so nothing is kept.
      const page = pageOf(
        provider,
        { output, record, layout, params },
        company,
        false
      );
      return {
        ...file,
        fileName: provider.fileName(record, params, page.data),
      };
    },
  };
};

export type {
  AskedOutput,
  OutputFile,
  OutputItem,
  OutputName,
  OutputProvider,
  Outputs,
  OutputSheets,
  OutputsOptions,
  PrintedOutput,
  PrintoutOptions,
  WholeDocument,
};
export { createOutputs };
