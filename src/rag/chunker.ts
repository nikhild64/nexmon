/**
 * Semantic & Overlapping Text Chunker for RAG Pipelines.
 */

export interface TextSplitterOptions {
  /** Maximum target characters per chunk. Default: 1000 */
  chunkSize?: number;
  /** Number of overlapping characters between adjacent chunks. Default: 200 */
  chunkOverlap?: number;
  /** Separators used in order of preference for natural boundary splitting */
  separators?: string[];
}

/**
 * Recursively splits document text into natural, overlapping chunks.
 */
export function recursiveTextSplitter(
  text: string,
  options: TextSplitterOptions = {},
): string[] {
  const chunkSize = Math.max(1, options.chunkSize ?? 1000);
  const chunkOverlap = Math.min(Math.max(0, options.chunkOverlap ?? 200), chunkSize - 1);
  const separators = options.separators ?? ["\n\n", "\n", ". ", "? ", "! ", " ", ""];

  if (!text || text.trim().length === 0) return [];
  if (text.length <= chunkSize) return [text.trim()];

  function splitText(content: string, separatorIndex: number): string[] {
    if (content.length <= chunkSize || separatorIndex >= separators.length) {
      // Hard split by chunkSize
      const hardChunks: string[] = [];
      let start = 0;
      const step = Math.max(1, chunkSize - chunkOverlap);
      while (start < content.length) {
        const end = Math.min(start + chunkSize, content.length);
        hardChunks.push(content.substring(start, end));
        if (end === content.length) break;
        start += step;
      }
      return hardChunks;
    }

    const separator = separators[separatorIndex];
    const rawSplits = separator ? content.split(separator) : content.split("");
    const finalChunks: string[] = [];
    let currentChunk = "";

    for (const split of rawSplits) {
      const candidate = currentChunk
        ? `${currentChunk}${separator}${split}`
        : split;

      if (candidate.length <= chunkSize) {
        currentChunk = candidate;
      } else {
        if (currentChunk.trim()) {
          finalChunks.push(currentChunk.trim());
        }

        // If a single piece is larger than chunkSize, recursively split with next separator
        if (split.length > chunkSize) {
          const subChunks = splitText(split, separatorIndex + 1);
          finalChunks.push(...subChunks);
          currentChunk = "";
        } else {
          // Carry over overlap from previous chunk
          if (chunkOverlap > 0 && currentChunk) {
            const overlapStart = Math.max(0, currentChunk.length - chunkOverlap);
            const overlapText = currentChunk.substring(overlapStart);
            currentChunk = `${overlapText}${separator}${split}`;
          } else {
            currentChunk = split;
          }
        }
      }
    }

    if (currentChunk.trim()) {
      finalChunks.push(currentChunk.trim());
    }

    return finalChunks;
  }

  return splitText(text, 0).filter((c) => c.length > 0);
}
