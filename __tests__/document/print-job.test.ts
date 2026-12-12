import type { PageSizeMm } from "@handijitcom/document-theme";
import type {
  PageSizeMm as PrintPageSizeMm,
  PdfJob,
  SilentPrintJob,
} from "@handijitcom/print/electron";
import { describe, expectTypeOf, test } from "vitest";

import type { PrintableDocument, RenderedDocument } from "../../lib/index";
import { createDocument, renderDocument } from "../../lib/index";

/** A stand-in for the theme stylesheet `readDocumentCss()` reads. */
const CSS = ".hd-doc{}";

// A document is laid out in @handijitcom/document-theme's sizes and printed by
// @handijitcom/print/electron. `npm run typecheck` holds the three together: a change on either
// side that breaks `printHtmlToPdf(createWindow, document)` fails here, at compile time.
describe("the documents @handijitcom/print takes", () => {
  test("a printable document should be a PdfJob, and with a printer a SilentPrintJob", () => {
    expectTypeOf<PrintableDocument>().toExtend<PdfJob>();
    expectTypeOf<RenderedDocument>().toExtend<PdfJob>();
    expectTypeOf<
      PrintableDocument & { deviceName: string }
    >().toExtend<SilentPrintJob>();
    expectTypeOf<PageSizeMm>().toEqualTypeOf<PrintPageSizeMm>();
    expectTypeOf(
      createDocument("", { title: "x", stylesheet: CSS })
    ).toExtend<PdfJob>();
    expectTypeOf(
      renderDocument("", {}, { title: "x", stylesheet: CSS })
    ).toExtend<PdfJob>();
  });
});
