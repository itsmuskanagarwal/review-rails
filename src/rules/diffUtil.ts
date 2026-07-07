import parseDiff from 'parse-diff';
import type { ChangedFile, DiffHunk } from './types.js';

/**
 * Extracts added-line hunks from a unified diff patch string, in the shape
 * the rule engine and the escalation selector both consume. Only additions
 * are surfaced deliberately — review-rails reviews what changed, not
 * pre-existing code the author didn't touch.
 */
export function extractHunks(file: ChangedFile): DiffHunk[] {
  if (!file.patch) return [];

  const [parsed] = parseDiff(toUnifiedPatch(file));
  if (!parsed) return [];

  const hunks: DiffHunk[] = [];
  for (const chunk of parsed.chunks) {
    const addedLines: string[] = [];
    let startLine: number | undefined;
    for (const change of chunk.changes) {
      if (change.type === 'add') {
        addedLines.push(change.content.slice(1));
        if (startLine === undefined && 'ln' in change) {
          startLine = (change as { ln: number }).ln;
        }
      }
    }
    if (addedLines.length > 0) {
      hunks.push({
        filename: file.filename,
        startLine: startLine ?? chunk.newStart,
        lineCount: chunk.newLines,
        // Full hunk text (header + every changed line), NOT just the "@@"
        // header — this is what gets sized for the token budget and what
        // actually gets sent to the LLM prompt, so it must be the real
        // content, not a one-line summary of it.
        content: [chunk.content, ...chunk.changes.map((c) => c.content)].join('\n'),
        addedLines,
      });
    }
  }
  return hunks;
}

/** parse-diff expects a full patch with file headers; GitHub's per-file patch omits them. */
function toUnifiedPatch(file: ChangedFile): string {
  const a = file.previousFilename ?? file.filename;
  const b = file.filename;
  return [`diff --git a/${a} b/${b}`, `--- a/${a}`, `+++ b/${b}`, file.patch ?? ''].join('\n');
}

/** All added lines across a file's patch, without hunk boundaries — used by simple line-scan rules. */
export function addedLinesOf(file: ChangedFile): string[] {
  return extractHunks(file).flatMap((h) => h.addedLines);
}
