---
name: accept-web-renderer-prs
description: Label web renderer issues and PRs, then review and merge eligible PRs from alec-watts.
---

## Label first

Add the existing `web renderer` label to open web renderer issues and PRs that lack it. Check titles, descriptions and changed paths for work on `@remotion/web-renderer` or client-side rendering, including tests and docs. Ignore incidental mentions. Use `gh issue edit <number> --add-label "web renderer"` or `gh pr edit <number> --add-label "web renderer"` to preserve other labels.

Label before filtering by author, draft status, recent pushes or merge eligibility. Only review non-draft web renderer PRs from `alec-watts`. Skip any PR that `alec-watts` pushed to within the last hour. Check push activity directly because adding a label changes the PR's `updatedAt`.

## When to leave a PR for manual review

Before editing or merging, read the discussion, reviews and full diff from the merge base to the current PR head. Even with green CI, keep the label and leave the PR otherwise untouched if any of these apply.

- The diff touches a package other than `packages/web-renderer/`, including `packages/media/`, `packages/core/`, `packages/renderer/` or `packages/docs/`. The only exception is an edit to `packages/docs/docs/client-side-rendering/limitations.mdx`. Check deletions and both paths of renames.
- CI time increased significantly or you cannot verify the web renderer timing. Use the comparison below.
- A maintainer requested changes or questioned the approach and hasn't cleared the concern. A new push or a reply from the author alone doesn't clear it.
- The diff changes more than 20 files overall, more than 8 production files, or more than 500 production lines (additions plus deletions). Count files under `packages/web-renderer/src/` outside `test/` as production. Include tests, snapshots and docs in the overall file count.
- The implementation goes beyond one focused fix. Trace each affected subsystem back to the reported problem. For example, if fixing CSS backgrounds also requires rewriting SVG selector matching or filter handling, flag those changes for a separate review.

Report the PR link, the reason for holding it and what could be split out, then continue with the other PRs.

## Check CI time

Use `gh run view <run-id> --json jobs` for the reviewed head and the base branch. For `Web renderer tests` and each affected job, compare its duration with the median of its last five successful base-branch runs on comparable runners and workloads. Measure from `startedAt` to `completedAt` to exclude queue time. Exclude skipped runs and cache hits that bypassed the tests. Assess the PR-only `Web renderer flake test` separately against similar PRs. See [Web renderer test time](../../../packages/web-renderer/TESTING.md).

Hold if a job takes at least 20% and at least 60 seconds longer than its baseline. Report the job, baseline, head time and increase. If the full web renderer job or its baseline is missing, hold and report what you could not verify.

## Merge criteria

- Apply independent scrutiny. Verify that the change fixes the reported problem and that the tests exercise the affected behavior without weakening existing coverage.
- Follow [`$pr-name`](../pr-name/SKILL.md). You may update the title.
- Resolve any outstanding Pullfrog feedback. You may push fixes and resolve merge conflicts.
- Changes to `limitations.mdx` must follow the guidance below before merging. You may push fixes.

Merge only when the label is present, all criteria pass and CI is green for the reviewed head. If the head changes, recheck the diff, CI time and other criteria before merging.

## `limitations.mdx` guidance

In `packages/docs/docs/client-side-rendering/limitations.mdx`, use one or two short sentences per property. State whether it is supported and summarize the main limitations for partial support. Do not include version numbers or `<AvailableFrom>` badges for individual properties. When support changes, update the existing entry instead of appending another caveat. Omit implementation details, test methodology and exhaustive lists of edge cases.

Only simplify recently introduced verbosity. Preserve the intro and longstanding explanations. Use the PR diff and Git history to distinguish recent additions from existing content.
