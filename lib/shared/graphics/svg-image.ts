// A drawing goes into a document the one way an image may: as a `data:` URL the document
// carries itself (its policy loads nothing else). An SVG inside an <img> runs no script and
// loads nothing either, so a chart or a code drawn here is as safe on the page as a photo.

const BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** The UTF-8 bytes of a text (the labels are Turkish). */
const utf8 = (text: string): number[] => {
  const bytes: number[] = [];
  for (const char of text) {
    const point = char.codePointAt(0) as number;
    if (point < 0x80) bytes.push(point);
    else if (point < 0x800)
      bytes.push(0xc0 | (point >> 6), 0x80 | (point & 63));
    else if (point < 0x10000)
      bytes.push(
        0xe0 | (point >> 12),
        0x80 | ((point >> 6) & 63),
        0x80 | (point & 63)
      );
    else
      bytes.push(
        0xf0 | (point >> 18),
        0x80 | ((point >> 12) & 63),
        0x80 | ((point >> 6) & 63),
        0x80 | (point & 63)
      );
  }
  return bytes;
};

/** Base64 of a text's UTF-8 bytes, without `btoa` (a worker and Node alike, any text). */
const base64 = (text: string): string => {
  const bytes = utf8(text);
  let out = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const [a = 0, b = 0, c = 0] = bytes.slice(index, index + 3);
    const triple = (a << 16) | (b << 8) | c;
    const left = bytes.length - index;
    out += BASE64[triple >> 18] as string;
    out += BASE64[(triple >> 12) & 63] as string;
    out += left > 1 ? (BASE64[(triple >> 6) & 63] as string) : "=";
    out += left > 2 ? (BASE64[triple & 63] as string) : "=";
  }
  return out;
};

/** An SVG document as the `data:` URL an <img src> takes. */
const svgDataUrl = (svg: string): string =>
  `data:image/svg+xml;base64,${base64(svg)}`;

export { base64, svgDataUrl };
