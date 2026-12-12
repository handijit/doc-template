const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

// The five markup characters, and the control characters (C0, DEL and C1) other than tab, line
// feed and carriage return: HTML calls them parse errors, and one stray control character in a
// product name must not reach a printed page as a box or a missing glyph.
const UNSAFE = /[&<>"'\p{Cc}]/gu;
const KEPT: ReadonlySet<string> = new Set(["\t", "\n", "\r"]);

/**
 * Text made safe for an HTML element or a quoted attribute value: `& < > " '` become entities
 * and control characters are dropped. Every value a template prints in HTML goes through it;
 * a program that writes HTML of its own uses it for every value from the user.
 */
const escapeHtml = (value: string | number): string => {
  if (typeof value === "number") {
    // A number is safe as it is written; NaN or Infinity in a document is a caller's mistake.
    if (!Number.isFinite(value))
      throw new TypeError(
        `escapeHtml: expected a string or a finite number, received ${String(value)}`
      );
    return String(value);
  }
  if (typeof value !== "string")
    throw new TypeError(
      `escapeHtml: expected a string or a finite number, received ${value === null ? "null" : typeof value}`
    );
  return value.replace(
    UNSAFE,
    (character) => ESCAPES[character] ?? (KEPT.has(character) ? character : "")
  );
};

export { escapeHtml };
