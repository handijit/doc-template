import type {
  FormPage,
  FormSheet as PrintFormSheet,
  LabelItem,
  LabelStockId,
  LabelTemplate,
  LabelWarning,
  LayoutOffsets,
} from "@handijitcom/print";
import { describe, expectTypeOf, test } from "vitest";

import type {
  FormItem,
  FormLabelStock,
  FormLayout,
  FormOffsets,
  FormSheet,
  FormWarning,
  RenderedForm,
} from "../../lib/index";

// doc-template states the shapes of @handijitcom/print's forms itself, so that print stays out of
// its declarations. `npm run typecheck` holds the two together both ways: a layout read from
// the store goes to print's renderers, and print's starters go into the store.
describe("the forms @handijitcom/print lays out", () => {
  test("a form's layout, items, calibration, sheet, warnings and page should be print's", () => {
    expectTypeOf<FormItem>().toExtend<LabelItem>();
    expectTypeOf<LabelItem>().toExtend<FormItem>();
    expectTypeOf<FormLayout>().toExtend<LabelTemplate>();
    expectTypeOf<LabelTemplate>().toExtend<FormLayout>();
    expectTypeOf<FormOffsets>().toExtend<LayoutOffsets>();
    expectTypeOf<LayoutOffsets>().toExtend<FormOffsets>();
    expectTypeOf<FormSheet>().toEqualTypeOf<PrintFormSheet>();
    expectTypeOf<FormWarning>().toEqualTypeOf<LabelWarning>();
    expectTypeOf<RenderedForm>().toEqualTypeOf<FormPage>();
    expectTypeOf<FormLabelStock>().toEqualTypeOf<LabelStockId>();
  });
});
