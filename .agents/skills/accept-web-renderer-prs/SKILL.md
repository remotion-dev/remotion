---
name: accept-web-renderer-prs
description: Review and merge eligible web-renderer pull requests from alec-watts.
---

Only consider non-draft web-renderer PRs from `alec-watts`. Skip any PR that `alec-watts` pushed to within the last hour.

## When to leave a PR for manual review

Before editing or merging, read the discussion, reviews and full diff from the merge base to the current PR head. Even with green CI, leave the PR untouched if any of these apply.

- A maintainer requested changes or questioned the approach and hasn't cleared the concern. A new push or a reply from the author alone doesn't clear it.
- The diff changes more than 20 files overall, more than 8 production files, or more than 500 production lines (additions plus deletions). Count files under `packages/web-renderer/src/` outside `test/` as production. Include tests, snapshots and docs in the overall file count.
- The implementation goes beyond one focused fix. Trace each affected subsystem back to the reported problem. For example, if fixing CSS backgrounds also requires rewriting SVG selector matching or filter handling, flag those changes for a separate review.

Report the PR link, the reason for holding it and what could be split out, then continue with the other PRs.

## Merge criteria

- Apply independent scrutiny. Verify that the change fixes the reported problem and that the tests exercise the affected behavior without weakening existing coverage.
- Follow [`$pr-name`](../pr-name/SKILL.md). You may update the title.
- Resolve any outstanding Pullfrog feedback. You may push fixes and resolve merge conflicts.
- Check changes to `limitations.mdx` against the guidance below. You may push fixes.

Merge only when all criteria pass and CI is green for the reviewed head. If the head changes, recheck the diff and criteria before merging.

## `limitations.mdx` guidance

In `packages/docs/docs/client-side-rendering/limitations.mdx`, keep recently added text to whether each property is supported and the exceptions for partial support. Preserve relevant support caveats, but omit implementation details and descriptions of testing methodology.

Only simplify recently introduced verbosity. Preserve the intro and longstanding explanations. Use the PR diff and Git history to distinguish recent additions from existing content.
