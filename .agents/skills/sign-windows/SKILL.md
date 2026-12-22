---
name: sign-windows
description: Check Azure Artifact Signing access before a Remotion release, troubleshoot Windows signing, or sign an approved compositor or Chromium build on the release Mac.
---

# Sign Windows binaries

Use a trusted, reviewed Remotion checkout on the release Mac. Keep signing credentials off CI and the Chromium build host. For a readiness question or an invocation without a specific signing request, run only the checks below. A check never authorizes a signature, publication or upload.

## Before signing

From the repository root, run the check for the requested target. Default to the compositor for an npm release.

```sh
python3 scripts/sign-windows.py check compositor
```

Use `check chromium` for a browser release. It skips the compositor's Cargo, runtime and FFmpeg checks.

- For missing tools or inputs, follow the [release machine setup](../../../scripts/windows-signing.md). Reuse the verified files in `~/.remotion/windows-signing`. Repeat any custom path overrides in every shell that checks, signs or publishes.
- For a readiness check, report a missing or expired Azure session and stop. During setup or an authorized release, use `~/.remotion/windows-signing/bin/az login` if installed there, otherwise `az login`. Let the user complete browser sign-in and MFA with the authorized signer in the signing tenant, then repeat the check. The signer obtains its own token. Never ask for one, print one or store one.
- If all Windows inputs match the verified ZIP, no Azure session or local runtime directory is needed. A changed build can still require signing before tagging. When signing is needed, a successful check confirms the CLI can obtain a token. Only the signing service can authorize a signature for `remotionag/remotionwindows`. On a permissions failure, check the selected account and profile signer role. Stop on any unresolved error or hash mismatch. Never change a pin just to pass the check.

## Compositor, FFmpeg and runtime DLLs

For an authorized npm release, return to the [release skill](../release/SKILL.md) after the check. Its `bun set-version.ts <version> --sign-windows` step reuses matching signatures, signs changed binaries in a temporary directory, and commits the verified ZIP alongside the unsigned build. The publish step requires that exact ZIP and verifies the extracted npm package before uploading. Neither `--list` nor `--check` exercises signing.

For an explicitly requested private signed copy, confirm the reviewed release tag and checkout match the requested version. Use a new temporary directory and keep the result private.

```sh
work=$(mktemp -d) &&
  python3 scripts/sign-windows.py stage-compositor packages/compositor-win32-x64-msvc "$work/signed" &&
  (cd "$work/signed" && bun pm pack --ignore-scripts --destination "$work" --quiet) &&
  tar -xzf "$work"/*.tgz -C "$work" &&
  python3 scripts/sign-windows.py verify-compositor "$work/signed" "$work/package"
```

Report the output path only after verification. Never invoke npm publishing for a private copy.

## Chromium

Only sign a browser build when requested separately. Follow the [Windows Chromium instructions](../../../packages/chrome-compile/win-x64/README.md#sign-the-release-zip) with the reviewed manifest, the unsigned ZIP digest from the trusted build log and a fresh output directory. Report the verified ZIP, size and SHA-256. Uploading the ZIP or changing download URLs requires a release request.
