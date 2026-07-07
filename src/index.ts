import * as core from '@actions/core';
import { loadStandardsConfig, StandardsConfigError } from './config/loader.js';
import { runDeterministicRules } from './rules/engine.js';
import { selectHunksForEscalation } from './selector/selector.js';
import { runLlmPass } from './llm/runLlmPass.js';
import { createProvider } from './llm/providerFactory.js';
import { createOctokit, resolveAuthorTeams } from './github/client.js';
import { resolvePullRequestRef, fetchPullRequestContext } from './github/context.js';
import { createOctokitCommentStore } from './github/commentStore.js';
import { upsertReviewComment } from './reporter/commentUpsert.js';
import { buildCommentBody, partitionFindings } from './reporter/commentBuilder.js';
import { determineCheckConclusion, summarizeForCheckRun } from './reporter/checkRun.js';
import type { Finding, PassedSignal } from './rules/types.js';

function getInput(name: string, fallback = ''): string {
  // Supports both the action.yml-declared env vars (RR_*) and @actions/core's
  // INPUT_* convention, so this also runs cleanly outside a composite step.
  return (
    process.env[name] ??
    core.getInput(name.replace(/^RR_/, '').toLowerCase().replace(/_/g, '-')) ??
    fallback
  );
}

async function run(): Promise<void> {
  const standardsPath = getInput('RR_STANDARDS_PATH', 'standards.yml');
  const githubToken = getInput('RR_GITHUB_TOKEN');
  const llmProvider = getInput('RR_LLM_PROVIDER', 'none');
  const llmApiKey = getInput('RR_LLM_API_KEY');
  const tokenBudgetInput = Number.parseInt(getInput('RR_TOKEN_BUDGET', '20000'), 10);
  const failOnBlock = getInput('RR_FAIL_ON_BLOCK', 'true') !== 'false';

  if (!githubToken) {
    core.setFailed('No GitHub token available (RR_GITHUB_TOKEN / github-token input).');
    return;
  }

  let config;
  try {
    const loaded = loadStandardsConfig(standardsPath);
    config = loaded.config;
    loaded.warnings.forEach((w) => core.warning(w));
  } catch (err) {
    if (err instanceof StandardsConfigError) {
      core.setFailed([err.message, ...err.details].join('\n'));
      return;
    }
    throw err;
  }

  const octokit = createOctokit(githubToken);
  const ref = resolvePullRequestRef();
  const ctx = await fetchPullRequestContext(octokit, ref);
  ctx.authorTeams = await resolveAuthorTeams(octokit, ref.owner, ctx.authorLogin);

  const { findings: deterministicFindings, passed: deterministicPassed } = runDeterministicRules(
    config.rules,
    ctx,
  );

  const { provider, note: providerNote } = createProvider(llmProvider, llmApiKey);
  core.info(providerNote);

  let judgmentFindings: Finding[] = [];
  let judgmentPassed: PassedSignal[] = [];
  const operationalNotes: string[] = [providerNote];

  if (provider) {
    const tokenBudget = config.llmReview?.tokenBudget ?? tokenBudgetInput;
    const scopes = config.llmReview?.scopes ?? [];
    const selection = selectHunksForEscalation(ctx, config.rules, scopes, tokenBudget);

    if (selection.skipped.length > 0) {
      operationalNotes.push(
        `${selection.skipped.length} hunk(s) matched judgment scope but were skipped: ${selection.skipped
          .map((s) => `${s.filename}:${s.startLine} (${s.reason})`)
          .join('; ')}`,
      );
    }

    const llmResult = await runLlmPass(provider, selection.selected, []);
    judgmentFindings = llmResult.findings;
    judgmentPassed = llmResult.passed;
    operationalNotes.push(...llmResult.notes);
  }

  const allFindings = [...deterministicFindings, ...judgmentFindings];
  const allPassed = [...deterministicPassed, ...judgmentPassed];
  const sections = { ...partitionFindings(allFindings), passed: allPassed, operationalNotes };

  const headSha = process.env.GITHUB_SHA ?? 'unknown';
  const commentBody = buildCommentBody(sections, config.commentTemplate, headSha);
  const store = createOctokitCommentStore(octokit, ref);
  const comment = await upsertReviewComment(store, commentBody, headSha);

  const conclusion = determineCheckConclusion(allFindings, failOnBlock);
  const summary = summarizeForCheckRun(allFindings);
  core.info(`review-rails: ${summary} (check conclusion: ${conclusion})`);

  core.setOutput('blockers', sections.blockers.length);
  core.setOutput('warnings', sections.warnings.length);
  core.setOutput('notes', sections.judgmentNotes.length);
  core.setOutput(
    'comment-url',
    `https://github.com/${ref.owner}/${ref.repo}/pull/${ref.number}#issuecomment-${comment.id}`,
  );

  if (conclusion === 'failure') {
    core.setFailed(`review-rails found blocking issues: ${summary}`);
  }
}

run().catch((err) => {
  core.setFailed(err instanceof Error ? err.message : String(err));
});
