/**
 * Pure TypeScript Zero-Dependency PDF Parser & Text Stream Extractor.
 */

export interface ParsedPdfResult {
  text: string;
  pages: string[];
}

export type PdfParserAdapter = (buffer: Buffer) => Promise<ParsedPdfResult>;

let customPdfAdapter: PdfParserAdapter | null = null;

/**
 * Registers an optional custom PDF parsing adapter (e.g. wrapper around pdf-parse).
 */
export function registerPdfParserAdapter(adapter: PdfParserAdapter | null): void {
  customPdfAdapter = adapter;
}

/**
 * Decodes PDF octal & escape sequences inside PDF string literals (e.g. \(, \), \\, \n, \r, \t, \123).
 */
function decodePdfLiteralString(str: string): string {
  return str
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(Number.parseInt(oct, 8)))
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\b/g, "\b")
    .replace(/\\f/g, "\f")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

/**
 * Extracts raw text from hex encoded strings `<48656c6c6f>`.
 */
function decodePdfHexString(hex: string): string {
  const cleanHex = hex.replace(/[^0-9a-fA-F]/g, "");
  let str = "";
  for (let i = 0; i < cleanHex.length; i += 2) {
    const code = Number.parseInt(cleanHex.substring(i, i + 2), 16);
    if (!Number.isNaN(code) && code >= 32) {
      str += String.fromCharCode(code);
    }
  }
  return str;
}

/**
 * Zero-dependency parser that extracts text blocks from raw PDF buffer.
 */
export async function parsePdfBuffer(buffer: Buffer): Promise<ParsedPdfResult> {
  if (customPdfAdapter) {
    return customPdfAdapter(buffer);
  }

  const raw = buffer.toString("binary");
  const pages: string[] = [];

  // Split raw content into object blocks or page streams
  const pageStreamRegex = /stream([\s\S]*?)endstream/gi;
  let match: RegExpExecArray | null;

  let fullText = "";

  while (true) {
    match = pageStreamRegex.exec(raw);
    if (match === null) break;

    const streamContent = match[1];
    // Find Begin Text (BT) ... End Text (ET) blocks
    const btRegex = /BT([\s\S]*?)ET/g;
    let btMatch: RegExpExecArray | null;
    let pageText = "";

    while (true) {
      btMatch = btRegex.exec(streamContent);
      if (btMatch === null) break;

      const block = btMatch[1];

      // Extract (Literal Text) Tj
      const tjRegex = /\(([\s\S]*?)\)\s*Tj/g;
      let tjMatch: RegExpExecArray | null;
      while (true) {
        tjMatch = tjRegex.exec(block);
        if (tjMatch === null) break;
        pageText += `${decodePdfLiteralString(tjMatch[1])} `;
      }

      // Extract [(Literal Text 1) 10 (Literal Text 2)] TJ
      const arrayTjRegex = /\[([\s\S]*?)\]\s*TJ/g;
      let arrMatch: RegExpExecArray | null;
      while (true) {
        arrMatch = arrayTjRegex.exec(block);
        if (arrMatch === null) break;

        const arrayContent = arrMatch[1];
        const stringItemRegex = /\(([\s\S]*?)\)/g;
        let strItemMatch: RegExpExecArray | null;
        while (true) {
          strItemMatch = stringItemRegex.exec(arrayContent);
          if (strItemMatch === null) break;
          pageText += decodePdfLiteralString(strItemMatch[1]);
        }
        pageText += " ";
      }

      // Extract <Hex Text> Tj
      const hexTjRegex = /<([0-9a-fA-F\s]+)>\s*Tj/g;
      let hexMatch: RegExpExecArray | null;
      while (true) {
        hexMatch = hexTjRegex.exec(block);
        if (hexMatch === null) break;
        pageText += `${decodePdfHexString(hexMatch[1])} `;
      }
    }

    const trimmedPage = pageText.replace(/\s+/g, " ").trim();
    if (trimmedPage.length > 0) {
      pages.push(trimmedPage);
      fullText += (fullText ? "\n\n" : "") + trimmedPage;
    }
  }

  // Fallback: If no BT...ET blocks were found (e.g. uncompressed raw text stream), clean up plain readable strings
  if (!fullText.trim()) {
    const rawStrings: string[] = [];
    const plainStringRegex = /\(([^()]{3,})\)/g;
    let psMatch: RegExpExecArray | null;
    while (true) {
      psMatch = plainStringRegex.exec(raw);
      if (psMatch === null) break;

      const candidate = decodePdfLiteralString(psMatch[1]).trim();
      if (candidate.length > 3 && /^[\x20-\x7E\s]+$/.test(candidate)) {
        rawStrings.push(candidate);
      }
    }
    fullText = rawStrings.join(" ").replace(/\s+/g, " ").trim();
    if (fullText) {
      pages.push(fullText);
    }
  }

  return {
    text: fullText,
    pages: pages.length > 0 ? pages : fullText ? [fullText] : [],
  };
}
