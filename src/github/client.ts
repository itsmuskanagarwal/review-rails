import * as github from '@actions/github';

export function createOctokit(token: string) {
  return github.getOctokit(token);
}

export type Octokit = ReturnType<typeof createOctokit>;

/**
 * Resolves the teams the given login belongs to within the current org.
 * Requires the token to have `read:org` scope; on any failure (missing
 * scope, not an org repo, rate limit) this degrades to `undefined` rather
 * than throwing, so path-policy rules that only use `allowedAuthors` keep
 * working without org-level permissions.
 */
export async function resolveAuthorTeams(
  octokit: Octokit,
  org: string,
  login: string,
): Promise<string[] | undefined> {
  try {
    const teams = await octokit.paginate(octokit.rest.teams.list, { org, per_page: 100 });
    const memberOf: string[] = [];
    for (const team of teams) {
      try {
        await octokit.rest.teams.getMembershipForUserInOrg({
          org,
          team_slug: team.slug,
          username: login,
        });
        memberOf.push(team.slug);
      } catch {
        // Not a member of this team, or insufficient perms to check — skip it.
        continue;
      }
    }
    return memberOf;
  } catch {
    return undefined;
  }
}
