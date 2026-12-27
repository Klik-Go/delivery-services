import { inflateSync } from "node:zlib";

/*
 * Reads back the text drawn into a PDF written by pdf-lib, for tests and BDD checks only: it
 * inflates each Flate stream and decodes the hex strings shown with `Tj`. It is not a general
 * PDF parser; it understands exactly what our renderers write.
 */

const STREAM = /stream\r?\n/g;

function decodeHex(hex: string): string {
  let out = "";
  for (let i = 0; i + 1 < hex.length; i += 2) {
    out += String.fromCharCode(Number.parseInt(hex.slice(i, i + 2), 16));
  }
  return out;
}

/** Every piece of text drawn in the PDF, in drawing order. */
export function pdfTextRuns(bytes: Uint8Array): string[] {
  const raw = Buffer.from(bytes);
  const latin = raw.toString("latin1");
  const runs: string[] = [];
  for (const match of latin.matchAll(STREAM)) {
    const start = match.index + match[0].length;
    const end = latin.indexOf("endstream", start);
    if (end < 0) continue;
    let content: string;
    try {
      content = inflateSync(raw.subarray(start, end)).toString("latin1");
    } catch {
      // Not a Flate stream (or not one of ours); nothing to read in it.
      continue;
    }
    for (const shown of content.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g)) {
      runs.push(decodeHex(shown[1] ?? ""));
    }
  }
  return runs;
}

/** All drawn text joined by newlines, for `includes` checks. */
export function pdfText(bytes: Uint8Array): string {
  return pdfTextRuns(bytes).join("\n");
}
