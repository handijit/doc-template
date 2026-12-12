// A pre-printed form (a bank's cheque leaf, a stationer's note form, a label) is stored as a
// layout of items in millimetres: `@handijitcom/print`'s `LabelTemplate`. doc-template states its
// shape here, as it states `PrintableDocument`, so that the pure entry's declarations need no
// print; a type test holds each shape to print's.

/** What every item of a form has: an id and a box in millimetres from the form's top left. */
type FormItemBox = {
  /** Unique within the form; a warning and a calibration name the item by it. */
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** One item of a form: print's `LabelItem` (texts and codes bind `{field}`). */
type FormItem = FormItemBox &
  (
    | {
        type: "text";
        text: string;
        /** Points. */
        fontSize: number;
        bold: boolean;
        align: "left" | "center" | "right";
        maxLines: number;
      }
    | {
        type: "barcode";
        symbology: "ean13" | "ean8" | "code128" | "itf14" | "gs1-128" | "auto";
        value: string;
        showText: boolean;
      }
    | { type: "qr"; value: string; ecc: "L" | "M" | "Q" | "H" }
    | { type: "datamatrix"; value: string; gs1: boolean }
    | {
        type: "line";
        orientation: "horizontal" | "vertical";
        /** Millimetres. */
        thickness: number;
      }
    | { type: "box"; thickness: number; filled: boolean }
    | {
        type: "image";
        /** A `data:image/…;base64,…` URL. */
        src: string;
        bitmap: { width: number; height: number; data: string } | null;
      }
  );

/** A form's layout: print's `LabelTemplate`, at the form's size. */
type FormLayout = {
  widthMm: number;
  heightMm: number;
  /** Drawn in order (later ones on top). */
  items: readonly FormItem[];
};

/** A printer's calibration for one form: print's `LayoutOffsets` (right and down positive). */
type FormOffsets = {
  xMm: number;
  yMm: number;
  /** Shifts of single items by id, added to the whole layout's. */
  items?: Readonly<Record<string, { xMm: number; yMm: number }>>;
};

/** A larger sheet the form is fed on: print's `FormSheet`. */
type FormSheet = {
  widthMm: number;
  heightMm: number;
  /** Where the form lies on the sheet, from its left and top edges. */
  xMm: number;
  yMm: number;
};

/** Why an item of a filled form did not come out as laid out: print's `LabelWarning`. */
type FormWarning = {
  itemId: string;
  code:
    | "EMPTY_VALUE"
    | "INVALID_VALUE"
    | "TEXT_TRUNCATED"
    | "CRAMPED"
    | "OUT_OF_BOUNDS"
    | "IMAGE_NOT_PRINTABLE";
  detail: string;
};

/**
 * A filled form as one page (print's `FormPage`): hand `html`, `widthMm` and `heightMm` to
 * `@handijitcom/print/electron`'s `printHtmlSilently` or `printHtmlToPdf`. A cheque or a note
 * with a warning should not be printed.
 */
type RenderedForm = {
  html: string;
  widthMm: number;
  heightMm: number;
  warnings: FormWarning[];
};

export type {
  FormItem,
  FormLayout,
  FormOffsets,
  FormSheet,
  FormWarning,
  RenderedForm,
};
