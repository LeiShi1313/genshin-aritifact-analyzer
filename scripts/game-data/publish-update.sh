#!/usr/bin/env bash
set -euo pipefail

# Only publish the exact tree verified by this run. A retry can reuse its PR.
[[ "$GITHUB_REF" == refs/heads/main && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
gh auth setup-git --hostname github.com
branch="automation/genshin-game-data"
version="$(git show :src/data/characterStats/manifest.generated.json | jq -er .gameVersion)"
title="Update Genshin game data to ${version}"
tree="$(git write-tree)"
[[ "$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)" == "$GITHUB_SHA" ]] || {
  echo "main advanced during generation. The next sync will use the new base." >&2
  exit 1
}

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
old="$(git rev-parse --verify --quiet "origin/$branch" || true)"
if [[ -n "$old" && "$(git rev-parse "$old^{tree}")" == "$tree" && "$(git rev-parse "$old^")" == "$GITHUB_SHA" ]]; then
  head="$old"
else
  # Never discard a maintainer's changes on the automation branch.
  if [[ -n "$old" ]] && ! git merge-base --is-ancestor "$old" HEAD; then
    [[ "$(gh api "repos/$GITHUB_REPOSITORY/commits/$old" --jq .author.login)" == 'github-actions[bot]' ]]
    git merge-base --is-ancestor "$old^" HEAD
  fi
  git switch --create "$branch"
  git commit -m "$title"
  head="$(git rev-parse HEAD)"
  git push --force-with-lease="refs/heads/$branch:$old" origin "HEAD:refs/heads/$branch"
fi

body="$(mktemp)"
cat > "$body" <<EOF
Generated Genshin ${version} metadata, localized assets, and progression.

- genshin-db \`${GENSHIN_DB_VERSION}\`
- genshin-data \`${GENSHIN_DATA_VERSION}\`
- Enka \`${ENKA_FALLBACK_REVISION}\`

[Generation, tests, type checks and build](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID})

New entries without reviewed sheet bonuses remain marked as partial in the calculator.
EOF

pr="$(gh pr list --base main --head "$branch" --state open --json number,isCrossRepository --jq 'map(select(.isCrossRepository == false))[0].number // empty')"
if [[ -z "$pr" ]]; then
  pr="$(gh pr create --base main --head "$branch" --title "$title" --body-file "$body")"
else
  gh pr edit "$pr" --title "$title" --body-file "$body"
fi
echo "Game-data PR $pr" >> "$GITHUB_STEP_SUMMARY"
[[ "$GITHUB_EVENT_NAME" == schedule ]] || exit 0

# Wait for the preview check to register before asking gh to watch all checks.
for _ in {1..60}; do
  count="$(gh api "repos/$GITHUB_REPOSITORY/commits/$head/check-runs" --jq '[.check_runs[] | select(.app.slug == "cloudflare-workers-and-pages" and .name == "Cloudflare Pages")] | length')"
  if (( count > 0 )); then break; fi
  sleep 5
done
(( count > 0 )) || { echo "Cloudflare Pages check did not start" >&2; exit 1; }
gh pr checks "$pr" --watch --fail-fast --interval 10
gh pr checks "$pr" --json name,state |
  jq -e 'any(.[]; .name == "Cloudflare Pages" and .state == "SUCCESS")'
gh pr view "$pr" --json baseRefName,baseRefOid,headRefOid,isDraft,mergeStateStatus,latestReviews,author |
  jq -e --arg base "$GITHUB_SHA" --arg head "$head" '
    .baseRefName == "main" and .baseRefOid == $base and .headRefOid == $head and
    .author.login == "app/github-actions" and (.isDraft | not) and
    .mergeStateStatus == "CLEAN" and all(.latestReviews[]; .state != "CHANGES_REQUESTED")'
gh pr merge "$pr" --merge --match-head-commit "$head"
