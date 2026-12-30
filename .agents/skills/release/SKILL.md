---
name: release
description: Release a new Remotion version
---

## Prepare the release locally

- Use a clean checkout on `main`. If a release commit was frozen, record its SHA and keep later upstream changes out of the build, tag and changelog. When main is busy in another checkout, use an isolated clone with a local `main` at the frozen SHA, the previous release tag, the correct upstream remote and the required local build configuration.
- Run the [Windows signing preflight](../sign-windows/SKILL.md#before-signing) for the compositor before creating the release tag. Stop if the check fails. The check skips Azure when all current inputs match the signed ZIP. Keep the signing environment available until tagging in case the build changes.
- Kill any `turbo` processes that might be running with SIGKILL
- Before beginning the release, verify that gcloud is logged in by running `gcloud auth print-access-token >/dev/null`. If it fails, run `gcloud auth login`, then repeat the check. Do not continue with the release until the check succeeds.
- Verify `aws sts get-caller-identity` uses the Lambda publishing account `678892195805`. If the session expired or uses another account, run `aws login` and select that account. The example project's `.env` uses the separate consumer account and cannot publish artifacts. The artifact publisher reads credentials from the AWS CLI; do not print or save exported credentials.
- Codex-specific: Before running release commands, make sure rbenv wins over the macOS system Ruby. Codex may start non-interactive shells with `/usr/bin` before `~/.rbenv/shims`, causing Ruby 2.6 to be used even though the user's terminal uses Ruby 3.3.x. Run release commands that may invoke Ruby/Bundler with:
  `PATH="$HOME/.rbenv/shims:$HOME/.rbenv/bin:$PATH" <command>`
  Verify with `PATH="$HOME/.rbenv/shims:$HOME/.rbenv/bin:$PATH" ruby --version`; it should use the user's rbenv Ruby, not `/usr/bin/ruby`. This matters because the lambda Ruby package currently resolves gems such as `json` that require Ruby >= 2.7.
- Check `npm whoami`. Only if it fails, run `npm login` (I will manually do 2FA in the browser)
- Verify `npm config get registry` is `https://registry.npmjs.org/`, the CLI supports `npm stage publish`, and 1Password is available for later dist-tag changes. Use a current npm CLI (11.16.0 worked for 4.0.552). Do not create a bypass token or retrieve the npm password.
- Run `bun i`
- Run `bun run update-checksums` from the repository root before tagging. Review any changes to `packages/docs/docs/miscellaneous/checksums.mdx` against the Chrome and whisper.cpp manifests, then run `bun run update-checksums --check`. Resolve mismatches before `set-version.ts` commits the release. The compositor section links to GitHub and needs no per-release hashes.
- Run `bun run build`
- Run `npm view remotion version` to get the current version number
- Before initial tagging, confirm both `git tag --list v<version>` and `git ls-remote --refs origin refs/tags/v<version>` succeed with empty output. The version script deletes existing tags. For a retry, verify and resume the existing release commit and tag. Never run the version script again on an in-progress release.
- Run `bun set-version.ts <version> --sign-windows`, where <version> is the current version plus 1. This rechecks the freshly built binaries, signs only changed inputs, and includes the verified ZIP in the release tag. Publishing and retries reuse that exact ZIP. If the exit code is not 0, abort the entire release process immediately. Do not pipe its output (e.g. into `tail`): the shell is zsh, so `$PIPESTATUS` is unavailable and the exit code gets lost. Redirect to a log file instead, then confirm the `v<version>` tag resolves to HEAD and its parent is the intended base.
- Run `cd packages/example && sh runlambda.sh && cd ../..`. If this fails, abort the release.

## Stage npm packages locally

Use the logged-in npm session for [staged publishing](https://docs.npmjs.com/staged-publishing/). Keep npm builds, signing, packaging, staging, verification and promotion local. The maintainer approves the batch and completes 2FA in the browser. Do not run `bun run release` or bare `bun publish.ts`. Both publish directly to `latest` before the checks below.

From the repository root after tagging and the Lambda test, create a private scratch directory. Keep its path for the entire release and all retries.

```bash
releaseVersion=$(node -p "require('./packages/core/package.json').version")
releaseTag="remotion-release-$(printf '%s' "$releaseVersion" | tr . -)"
releaseDir=$(mktemp -d "${TMPDIR:-/tmp}/remotion-release-$releaseVersion.XXXXXXXX")
packDir="$releaseDir/packs"
stageScript=.agents/skills/release/scripts/stage.ts
bun publish.ts --list > "$releaseDir/packages.txt"
bun publish.ts --pack-to="$packDir"
```

- Stop on any failed command. Review the package list and `$packDir/manifest.json`. The pack command runs the existing prepublish hooks, Bun dependency rewriting, license and build checks, and signed Windows archive verification. It saves the exact tarballs and checksums without uploading. Keep these bytes through promotion. Tarball uploads skip npm lifecycle hooks, so [publish the Cloud Run image](#publish-the-cloud-run-image) explicitly before promoting `latest`.
- Check that the package list matches the intended release and the npm account can publish each package. First-time packages have no previous `latest` to restore. Plan them separately before staging anything. Review existing stages with `npm stage list --json` and resolve conflicting versions or actors. Never approve unrelated items.
- Run `bun "$stageScript" upload "$packDir"`. For a pilot, append a single package name, then run the full command. The helper checks HEAD against the version tag and manifest, verifies local bytes and previous tags, saves `previous.json`, and uses `npm stage publish` with public access and the temporary tag. It records a receipt beside each archive and skips matching existing stages. It never approves or promotes.
- On failure, inspect the receipt, `npm stage list --json`, public version, tags and lifecycle status before retrying. An empty receipt records an attempt with unknown outcome. If the stage exists, check the actor, access, tag, version and shasum. Use `npm stage download <id>` in a fresh directory and compare to the original file. For matching bytes only, restore the receipt as `{"<package>":{"stageId":"<id>","version":"<version>","integrity":"<integrity>","shasum":"<shasum>"}}`. Only after verifying absence both on npm and in staging, move that one failed receipt aside and rerun the upload for that package using the saved archive. Never upload a pending or published version again.
- Poll `npm stage list --json` about once a minute while drafting the changelog. Only `staged` is ready for approval. Investigate missing, blocked, rejected, manual-review or unknown states. If still `validating` after an hour, report pending and leave `latest` unchanged.
- Run `bun "$stageScript" verify "$packDir"` before approval. It rechecks previous tags and verifies the actor, access, tag, version, receipt and status of each stage, then downloads every staged tarball and compares its bytes to the local archive. Stop on any mismatch.

## Approve one batch in the browser

- Open `https://www.npmjs.com/settings/<npm-user>/staged-packages` with the same account. Refresh after validation. Use **Load more** until all packages are visible. Select **Add to batch** for each verified version. Check the **In batch** entries against the exact manifest, including scoped names, version and count. npm allows [up to 100 versions per batch](https://docs.npmjs.com/staged-publishing/), one per package. Split larger releases into disjoint batches while keeping the same promotion gate.
- Hand the page to the maintainer for final approval and 2FA. Wait for processing to finish. Keep the results available for review. If a long dialog cannot scroll, capture the failed rows and use the top **Close** button when finished.
- Batch approval can partially succeed. On 4.0.552 the dialog showed 73 of 77 successes even though all 77 were published. Always reconcile the remaining stages and the public registry before any retry. Never resubmit a batch based on the dialog count.

## Verify the public release

- For every package in `$releaseDir/packages.txt`, require `npm view <package>@<version> version --json --prefer-online` and `npm view <package> dist-tags --json --prefer-online`. Check the temporary tag points at the exact version and `latest` still matches `$packDir/previous.json`.
- Run `npm pack <package>@<version> --ignore-scripts --prefer-online --json --pack-destination <fresh-directory>` for each package. Require a successful anonymous download of the public tarball and compare the actual bytes to the saved archive. Check the downloaded file itself, not just registry metadata. Run bounded parallel checks, keep per-package results, and poll unresolved entries about once per minute. A cached 404 can persist for five minutes after publishing. Check response age and cache headers before retrying.
- If needed, check [npm lifecycle status](https://api-docs.npmjs.com/) with publish access at `GET https://registry.npmjs.org/-/package/<encoded-package-name>/version/<version>/status` (for example `@remotion%2Fwhisper-web`). Keep credentials out of logs. Investigate unexpected states or mismatched content. Stop promotion until all archives match. After an hour of validation, report the release as pending.
- Before promoting `latest`, once all packages are installable, run `bun run publishlambdaartifacts`. It downloads the exact released `@remotion/lambda` package, checks its npm integrity and ZIP checksum, and publishes `arm64.zip`, `arm64.zip.sha256`, and `manifest.json` to `s3://remotionlambda-binaries-<region>/functions/v<version>/` in every region listed in the package's `function-manifests.json`. The Lambda prepublish build generates that metadata from the same settings as `deployFunction()`. Keep the npm package and hosted artifact bytes identical; do not rebuild the ZIP for upload.
  - Require successful public byte verification in every region before promotion. On failure, leave `latest` unchanged, fix the cause, and rerun the same command. Matching existing objects are reused; differing objects are never overwritten. Use `bun run publishlambdaartifacts --check` for verification without AWS writes.
  - The regional buckets must already allow public `s3:GetObject` on `functions/*`. The command does not change bucket policies, ACLs, or lifecycle rules. Provision this prefix when adding a region, and retain old artifacts for pinned deployments. Versions published before this metadata was added, including `4.0.543`, require the original manual publishing procedure.

## Publish the Cloud Run image

After verifying the public npm packages, publish and verify the production image before moving any `latest` tags. This can run alongside Lambda artifact publication.

From the frozen release checkout, confirm `HEAD` matches `v$releaseVersion` and `$packDir/manifest.json`. Build the local runtime and check the same version import that [the publisher](../../../packages/cloudrun/container/submit.mjs) uses to tag the image. Stop if either command fails.

```bash
image="us-docker.pkg.dev/remotion-dev/production/render:$releaseVersion"
(
  cd packages/cloudrun &&
    bun build.ts &&
    cd container &&
    node --input-type=module -e 'import {VERSION} from "remotion/version"; if (VERSION !== process.argv[1]) throw Error("Unexpected version " + VERSION)' "$releaseVersion"
)
```

- Before submitting or retrying, check `gcloud builds list --project=remotion-dev --region=global --filter="images=$image" --format=json` and `gcloud artifacts docker images describe "$image" --project=remotion-dev --format='value(image_summary.digest)'`. Wait for any pending or running build for this image and recheck the registry. If the tag exists, verify it below and reuse it. Never overwrite it or treat an authentication or network error as a missing image.
- Only when the registry confirms the image is absent and no build is pending, running or awaiting propagation, submit the production build from the repository root.

  ```bash
  (
    cd packages/cloudrun/container &&
      CLOUDSDK_CORE_PROJECT=remotion-dev CLOUDSDK_BUILDS_REGION=global ARTIFACT_REGISTRY_ENV=production node submit.mjs
  ) >> "$releaseDir/cloudrun-build.log" 2>&1
  ```

- Require a `SUCCESS` build whose `results.images` entry for `$image` matches the registry digest. Verify the public manifest resolves to that digest and the runtime files in the final image layer match `packages/cloudrun/container/dist` byte for byte. Record the build ID and digest in `$releaseDir`.
- On failure, interruption or mismatch, leave `latest` unchanged. Report the problem and resume from the build history and registry checks without republishing npm packages. Recreate the local runtime from the same tag if needed.

## Promote and finish the release

- Recheck every package's `latest` against `previous.json` and its temporary tag against `$releaseVersion`. Use the logged-in session for `npm dist-tag add <package>@<version> latest`. Run one write at a time, with `remotion` and `create-video` last. Batch approval covers publication only. For each tag write, including cleanup and rollback, fetch a fresh OTP into that process's environment. Do not print it or enable shell tracing.

  ```bash
  (
    otp=$(op item get Npmjs --otp --account remotiondev.1password.com) &&
      npm_config_otp="$otp" npm dist-tag add "$package@$releaseVersion" latest
  )
  ```

  If a write fails, re-read the tags with `npm dist-tag ls <package> --prefer-online` first. If the OTP expired and the change is still missing, wait 30 seconds and retry once. Never overwrite unexpected concurrent tag changes.

- Promotion is non-atomic. Record each attempt and verify `npm view <package> dist-tags.latest --prefer-online` for the entire manifest, rechecking mismatches sequentially. On partial failure, reconcile every attempted write, restore only the tags moved by this release to their recorded versions, verify rollback, and report any unresolved packages.
- Once all `latest` tags match, remove the temporary tag with `npm dist-tag rm <package> "$releaseTag"` using the same fresh OTP procedure. Verify all `latest` tags again and confirm the temporary tag is absent everywhere. Resume partial cleanup only for remaining temporary tags pointing to this release.
- Publish the private SDKs with `bunx turbo run publishprivate --concurrency=1 --force` from the release checkout. Check existing versions before running or retrying since the SDK scripts can replace tags. Protect any existing `~/.pypirc` by isolating the Python publisher's home. Alternatively, exclude Python with `--filter='!@remotion/lambda-python'`, build its source distribution and wheel from the tag in a clean virtual environment and upload with Twine using credentials scoped to the uploader process. Verify the Go, PHP and Ruby SDK tags and both RubyGems and PyPI independently. The Ruby and Python publishers can hide upload failures.
- Push only the release tag and the update to `main`. If upstream has advanced since the freeze, merge the exact tagged commit into the latest upstream main on a separate local branch. Verify both histories and review the merge diff against the original release changes. Preserve the tag and never force-push. With the intended new main commit checked out, use `git push --atomic origin HEAD:refs/heads/main "refs/tags/v$releaseVersion"`. Verify the remote tag and main ancestry, then return to the frozen release checkout for templates. Stop and report any failure.
- Run `bun run publishtemplates` from the repository root to republish every template after the public packages have been promoted. If any template fails to publish, stop the release workflow and report the failure.

## GitHub release

- Generate a changelog in markdown and save it to `/tmp/release-<version>.md`:
  - Run `git log v<previous_version>..v<new_version> --oneline` to get all commits
  - Extract PR numbers from merge commits
  - For each PR, run `gh pr view <number> --json title,author,number,url --jq '"* \(.title) by @\(.author.login) in \(.url)"'`
  - Start the release notes with a short paragraph summarizing the most important changes for users. In a couple of sentences, explain what users can now do or which problems are fixed. Link relevant phrases to the docs or PRs, as in [v4.0.552](https://github.com/remotion-dev/remotion/releases/tag/v4.0.552).
  - Give the summary no heading of its own. Leave a blank line, then write the exact heading `## What's Changed`. Studio shows the introduction by default and puts everything from this heading onward behind the **Full changelog** toggle.
  - Categorize PRs into sections: "What's Changed", "Templates", "Docs", "Internal"
  - Also use the "Elements" and "Internal and Experimental" sections when previous releases do
  - In "What's Changed", put headline features (especially ones with new docs pages) first, then sort items so that entries for the same package are adjacent (no subheadings, just sorted order). Changes to the `remotion` core package should appear first
  - Strip redundant prefixes from PR titles (e.g. remove "Docs:" from items in the Docs section)
  - Linkify items whose PR added a new documentation page: run `git diff --diff-filter=A --name-only v<previous_version>..v<new_version> -- 'packages/docs/docs/**/*.mdx' 'packages/docs/docs/**/*.md'` to list added docs pages, map each added page to the PR that introduced it, and wrap that item's title in a markdown link to the page (e.g. `* [<title>](https://remotion.dev/docs/<slug>) by @author in <url>`). Determine the URL from the page's `slug:` frontmatter if present, otherwise from its file path relative to `packages/docs/docs/`. Leave items without a new docs page unlinked.
  - "Templates" is a separate section for any template-\* changes
  - Check for genuinely new contributors by running `gh api repos/remotion-dev/remotion/contributors --paginate --jq '.[].login'` and comparing against PR authors. Only add a "New Contributors" section for authors not in that list
  - Add `**Full Changelog**: https://github.com/remotion-dev/remotion/compare/v<previous_version>...v<new_version>` at the bottom
  - Match the rest of the changelog to the previous GitHub release (check with `gh release view v<previous_version>`).
  - Don't release until you get approval. Allow me to edit it before. This does not block the npm steps: draft the changelog while npm scans packages, and continue with promotion, private publishing, pushes and templates without waiting.
  - After approval, re-read `/tmp/release-<version>.md` (I may have edited it) and run `gh release create v<version> --title v<version> --notes-file /tmp/release-<version>.md --verify-tag`.
  - Verify the GitHub release body matches the approved file. Check the `Publish latest release` workflow for the release tag. It posts the changelog to Discord in multiple messages. If it fails, check which messages arrived before retrying. Rerunning the workflow duplicates earlier messages. Report any missing messages and obtain permission before sending them manually.
