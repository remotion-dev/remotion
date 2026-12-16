---
name: remotion-upgrade
description: Upgrade Remotion and related project dependencies on request
version: 4.0.550
---

# Upgrade Remotion

Only upgrade packages when the user requests an upgrade. Explain that this updates the project's dependency manifests and lockfile. Leave agent skills, plugins, marketplaces and hooks unchanged. Users manage those separately through their original installer.

1. Inspect the project manifests and lockfile to identify the package manager and workspaces. Preserve unrelated changes.
2. If the project has `@remotion/cli` version 4.0.503 or later, run:

   ```bash
   npx remotion upgrade --skip-skills
   ```

   Keep `--skip-skills` to limit the upgrade to packages. Skip the manual upgrade below.

3. If the CLI is absent, older or lacks `--skip-skills`, upgrade packages manually:
   - Get the latest stable Remotion version with `npm view remotion version`.
   - Find every installed `remotion` and `@remotion/*` dependency across the project and upgrade them all to that exact version. Preserve their dependency sections and the project's workspace or catalog conventions.
   - Read the `@remotion/studio` dependencies for the target Remotion version using `npm view @remotion/studio@<version> dependencies --json`. Align installed auxiliary packages such as `zod`, `mediabunny`, and `@huggingface/transformers` with the versions listed there. Use the `mediabunny` version for installed `@mediabunny/*` packages.
   - Run the project's package manager to update its lockfile.
4. Review the manifest and lockfile diff. Ensure all Remotion packages use one version and installed auxiliary packages use their recommended versions. If the CLI is available, run `npx remotion versions` as an additional check.

The [Remotion releases](https://github.com/remotion-dev/remotion/releases) contain the changelog and may be useful for summarizing relevant changes after the upgrade.
