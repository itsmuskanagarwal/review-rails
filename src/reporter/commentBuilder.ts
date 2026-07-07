import type { Finding, PassedSignal, StandardsConfig } from '../rules/types.js';

export interface CommentSections {
  blockers: Finding[];
  warnings: Finding[];
  judgmentNotes: Finding[];
  passed: PassedSignal[];
  operationalNotes: string[];
}

export function partitionFindings(findings: Finding[]): {
  blockers: Finding[];
  warnings: Finding[];
  judgmentNotes: Finding[];
} {
  return {
    blockers: findings.filter((f) => f.severity === 'block'),
    warnings: findings.filter((f) => f.severity === 'warn' && f.source === 'deterministic'),
    judgmentNotes: findings.filter((f) => f.severity === 'note' || f.source === 'judgment'),
  };
}

/**
 * Builds the single consolidated comment body (PDF section 3, Reporter):
 * Blockers / Warnings / Judgment notes / "What passed", never 40 inline
 * nags. Tone is configurable via standards.yml's commentTemplate — the spec
 * explicitly calls out "never scolding tone" as a requirement, not a nicety.
 */
export function buildCommentBody(
  sections: CommentSections,
  template: StandardsConfig['commentTemplate'] | undefined,
  commitSha: string,
): string {
  const t = {
    intro: template?.intro ?? "Here's what review-rails found on this push.",
    blockersHeading: template?.blockersHeading ?? '🚫 Blockers',
    warningsHeading: template?.warningsHeading ?? '⚠️ Warnings',
    judgmentHeading: template?.judgmentHeading ?? '🧠 Judgment notes',
    passedHeading: template?.passedHeading ?? '✅ What passed',
  };

  const parts: string[] = [marker(commitSha), `### review-rails\n\n${t.intro}`];

  parts.push(renderFindingSection(t.blockersHeading, sections.blockers));
  parts.push(renderFindingSection(t.warningsHeading, sections.warnings));
  parts.push(renderFindingSection(t.judgmentHeading, sections.judgmentNotes));
  parts.push(renderPassedSection(t.passedHeading, sections.passed));

  if (sections.operationalNotes.length > 0) {
    parts.push(
      `<details>\n<summary>Operational notes</summary>\n\n${sections.operationalNotes
        .map((n) => `- ${n}`)
        .join('\n')}\n</details>`,
    );
  }

  parts.push(
    `\n<sub>review-rails • deterministic rules + budgeted LLM escalation • [standards.yml](../blob/HEAD/standards.yml)</sub>`,
  );

  return parts.filter(Boolean).join('\n\n');
}

function renderFindingSection(heading: string, findings: Finding[]): string {
  if (findings.length === 0) return '';
  const lines = findings.map((f) => {
    const location = f.filename ? ` — \`${f.filename}${f.line ? `:${f.line}` : ''}\`` : '';
    return `- **[${f.ruleId}]**${location}: ${f.message}`;
  });
  return `#### ${heading}\n\n${lines.join('\n')}`;
}

function renderPassedSection(heading: string, passed: PassedSignal[]): string {
  if (passed.length === 0) return '';
  const lines = passed.map((p) => `- **[${p.ruleId}]** ${p.message}`);
  return `#### ${heading}\n\n${lines.join('\n')}`;
}

/** Stable marker used to find this PR's comment across runs, embedding the triggering commit SHA. See docs/concurrency.md. */
export function marker(commitSha: string): string {
  return `<!-- review-rails:comment-id --><!-- review-rails:commit=${commitSha} -->`;
}

export function isReviewRailsComment(body: string): boolean {
  return body.includes('<!-- review-rails:comment-id -->');
}

export function extractCommitShaFromComment(body: string): string | undefined {
  return body.match(/<!-- review-rails:commit=([0-9a-f]+) -->/)?.[1];
}
