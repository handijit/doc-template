import { encodeCode128, encodeQr, renderBarcodeSvg } from "@handijitcom/print";
import type { QrOptions } from "@handijitcom/print";

import { svgDataUrl } from "./svg-image";

// The codes on a card, a sheet's row or a certificate are drawn by @handijitcom/print (the
// portfolio's one barcode encoder); here they become an image the document carries. The SVG
// scales without blur, so the template sizes it (`style="width:18mm"`).

const ECC_LEVELS: ReadonlySet<string> = new Set(["L", "M", "Q", "H"]);

/** A QR code of a text (UTF-8, error correction `M` unless given) as a `data:` URL. */
const qrImage = (value: string, ecc = "M"): string => {
  if (!ECC_LEVELS.has(ecc))
    throw new RangeError(`qr: error correction must be L, M, Q or H`);
  return svgDataUrl(
    renderBarcodeSvg(encodeQr(value, { ecc: ecc as QrOptions["ecc"] }), {
      module: 1,
    })
  );
};

/** A Code 128 barcode of an ASCII text, its digits under it, as a `data:` URL. */
const barcodeImage = (value: string): string =>
  svgDataUrl(renderBarcodeSvg(encodeCode128(value), { module: 1 }));

export { barcodeImage, qrImage };
