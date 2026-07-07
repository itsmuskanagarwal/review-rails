import micromatch from 'micromatch';
import type { PullRequestContext, Rule, DiffHunk } from '../rules/types.js';
import { extractHunks } from '../rules/diffUtil.js';

/** Rough, deliberately conservative token estimate — see docs/escalation-selector-design.md. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * A single file's line-count is a decent, cheap proxy for "is this a
 * generated/minified file that will blow the budget on its own." Any file
 * whose single largest hunk alone exceeds this fraction of the total budget
 * is excluded entirely rather than partially included — a partial review of
 * a minified bundle is worse than no review (PDF section 7, R1).
 */
const MAX_SINGLE_HUNK_BUDGET_FRACTION = 0.5;

export interface SelectedHunk {
  hunk: DiffHunk;
  /** Rubric strings from any judgment rules that matched this hunk, plus a generic one if matched only by scope. */
  rubrics: string[];
  estimatedTokens: number;
}

export interface SelectionResult {
  selected: SelectedHunk[];
  skipped: { filename: string; startLine: number; reason: string }[];
  totalEstimatedTokens: number;
}

/**
 * Implements Strategy 3 from docs/escalation-selector-design.md: union of
 * `llmReview.scopes` and rule-triggered (`judgment: true`) hunks, deduped,
 * filtered for oversized single hunks, then packed smallest-first against
 * the token budget.
 */
export function selectHunksForEscalation(
  ctx: PullRequestContext,
  rules: Rule[],
  scopes: string[],
  tokenBudget: number,
): SelectionResult {
  const judgmentRules = rules.filter((r) => r.judgment === true);
  const candidates = new Map<string, SelectedHunk>();

  for (const file of ctx.files) {
    const matchesScope = scopes.length > 0 && micromatch.isMatch(file.filename, scopes);
    const matchingRules = judgmentRules.filter((r) => {
      const paths = ruleScopePaths(r);
      return paths.length === 0 || micromatch.isMatch(file.filename, paths);
    });

    if (!matchesScope && matchingRules.length === 0) continue;

    for (const hunk of extractHunks(file)) {
      const key = `${hunk.filename}:${hunk.startLine}`;
      const rubrics = matchingRules.map((r) => r.rubric).filter((r): r is string => Boolean(r));
      const existing = candidates.get(key);
      if (existing) {
        existing.rubrics = Array.from(new Set([...existing.rubrics, ...rubrics]));
      } else {
        candidates.set(key, {
          hunk,
          rubrics,
          estimatedTokens: estimateTokens(hunk.content),
        });
      }
    }
  }

  const skipped: SelectionResult['skipped'] = [];
  const singleHunkCap = Math.floor(tokenBudget * MAX_SINGLE_HUNK_BUDGET_FRACTION);
  const withinCap = Array.from(candidates.values()).filter((c) => {
    if (c.estimatedTokens > singleHunkCap) {
      skipped.push({
        filename: c.hunk.filename,
        startLine: c.hunk.startLine,
        reason: `hunk alone estimated at ${c.estimatedTokens} tokens, exceeding ${Math.round(
          MAX_SINGLE_HUNK_BUDGET_FRACTION * 100,
        )}% of the ${tokenBudget}-token budget — likely a generated or minified file. Excluded to protect the budget for everything else.`,
      });
      return false;
    }
    return true;
  });

  // Smallest-first packing: see docs/escalation-selector-design.md for rationale.
  withinCap.sort((a, b) => a.estimatedTokens - b.estimatedTokens);

  const selected: SelectedHunk[] = [];
  let spent = 0;
  for (const candidate of withinCap) {
    if (spent + candidate.estimatedTokens > tokenBudget) {
      skipped.push({
        filename: candidate.hunk.filename,
        startLine: candidate.hunk.startLine,
        reason: 'token budget exhausted',
      });
      continue;
    }
    selected.push(candidate);
    spent += candidate.estimatedTokens;
  }

  return { selected, skipped, totalEstimatedTokens: spent };
}

function ruleScopePaths(rule: Rule): string[] {
  switch (rule.type) {
    case 'judgment':
      return rule.scopes;
    case 'forbidden-pattern':
    case 'size-budget':
      return rule.paths ?? [];
    case 'path-policy':
      return rule.paths;
    case 'required-pairing':
      return rule.changed;
    case 'commit-format':
      return [];
    default:
      return [];
  }
}
