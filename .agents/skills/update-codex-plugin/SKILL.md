---
name: update-codex-plugin
description: Update Remotion's published Codex and ChatGPT directory plugin to a released Remotion version. Prepare the ZIP from the official Codex plugin repository, preserve its listing metadata, and upload and publish through OpenAI Platform.
---

# Update the Codex plugin

Update the existing public Remotion plugin, whose identity is
`plugins~Plugin_efd07789186881918253a50acfc32762`.

- Dashboard: https://platform.openai.com/plugins/manage/plugins~Plugin_efd07789186881918253a50acfc32762
- Public listing: https://chatgpt.com/plugins/plugins~Plugin_efd07789186881918253a50acfc32762
- Release source: https://github.com/remotion-dev/codex-plugin

The monorepo release pipeline builds Codex skills from `packages/skills` through
`packages/agent-plugin` and publishes them to this GitHub repository. Updating the
public directory requires the upload and publication workflow below.
`codex plugin add` and marketplace upgrades manage local installations.
Use the released Codex package from this repository as the source for the upload.

As checked on 2026-10-08, OpenAI documents a dashboard ZIP upload workflow, and
the available CLI has no public-directory publishing command. Use browser tools
for this part. Prefer a documented publishing API if one becomes available;
do not replay private dashboard requests or extract browser credentials.
Current reference: [OpenAI plugin submission](https://developers.openai.com/plugins/deploy/submission).

## Inspect the current release

Use the browser's signed-in OpenAI Platform session. Confirm the Remotion
organization and the existing plugin identity. The dashboard's **Publication
Version** is authoritative; the local plugin cache can lag behind it.

Read the version selector and review state before uploading. If the requested
version is already published, report that. If its draft or review already exists,
continue that version instead of making a duplicate. Do not cancel another
active review just to upload again.

Select the **Published** version under **Metadata & Skills**, then use **More
plugin actions → Download release ZIP**. Use the actual downloaded file path.
This is the baseline for preserving listing text, branding, and publication
settings. An installed cache is not a substitute for the published package.

## Prepare the ZIP

Run from the monorepo root:

```bash
python3 .agents/skills/update-codex-plugin/scripts/prepare-release.py \
  --published-zip /absolute/path/to/downloaded-release.zip
```

By default, the helper resolves the latest stable Remotion GitHub release. To
use a user-requested release, add `--version 4.0.534`. It requires `gh` and Python
3, fetches the corresponding tag from `remotion-dev/codex-plugin`, pins its commit,
and creates a temporary staging directory and upload ZIP outside the checkout.
It does not publish, install, or modify the monorepo.

The helper takes skills and the MCP server configuration from the tagged Codex
package. It also accepts older skills-only ZIPs as the published baseline.
It preserves the published `interface`, assigned `id`, and OpenAI `extensions`,
including referenced listing assets. The helper replaces the original subtitle,
long description, and previous default website, privacy, and terms links with values
from the tagged package. It preserves custom values. Check
`short_description_override`, `long_description_override`, and
`listing_url_overrides`. Check the final ZIP for redirects and verify which
Remotion versions the linked privacy policy and terms cover.
Inspect its JSON report, particularly `preserved_manifest_differences`. Keep
those overrides for a skills update; change them only when the task includes a
listing change. If the source package structure has changed incompatibly, adapt
the helper before uploading instead of silently dropping components.

Check the reported source commit, version, skill names, and ZIP path. For an
MCP-enabled release, `mcp_server_url` must be `https://remotion.dev/mcp`.
The helper validates the manifest reference and the packaged HTTP configuration.
It keeps the tagged package's OpenAI authentication metadata for OAuth discovery
and dynamic client registration.
With the monorepo dependencies installed, validate relative
links in the staged skills from the monorepo root:

```bash
SKILLS_ROOT="/absolute/path/to/staged/remotion/skills" bun packages/skills/scripts/validate-links.ts
```

Also run the handwritten checks for the monorepo's Codex and portable plugin
builds:

```bash
bun run --cwd packages/agent-plugin test
```

Fix packaging findings before uploading. These local structural checks do not
replace the dashboard's metadata and skill review.

## Upload and publish in the browser

An instruction to update this published plugin covers its normal upload and
publication workflow. Honor narrower requests such as preparing a ZIP, creating
a skill, or uploading a draft; those alone do not authorize publication.

1. Open the existing plugin and click **Upload new version**, **Upload plugin to
   make changes**, or **Upload plugin to fix issues**, whichever the dashboard shows.
2. In **Upload new version**, keep the existing verified Remotion developer
   identity. Choose the helper's ZIP using the browser tool's file-upload API,
   reading its upload documentation first. Choosing the file can start the upload
   immediately; inspect the result before clicking **Upload plugin** or retrying.
   If Chrome's extension upload requires **Allow access to file URLs**, the native
   picker also works: select the correct Chrome tab through the native app tool,
   click **Choose file**, press Command-Shift-G, read the new accessibility state,
   set the path field to the exact ZIP, press Return, verify the selected filename,
   then click **Open**. Do not change extension permissions just for this fallback.
3. Confirm the new version under **Metadata & Skills**. Read metadata and skill
   check results for that version, not the older published version. Refresh the
   browser state after actions; do not reuse stale element indices.
4. Follow the displayed review workflow. Read findings before deciding whether
   they block submission. A skill can show **Needs attention** while the version
   is **Approved** and **Ready to publish**; a warning alone does not establish
   that review failed. If a new ZIP is needed, fix the staged package and
   recreate it, preserving the release's provenance. Do not keep uploading the
   same ZIP to retry pending scans.
5. When the requested version is approved and publication is authorized, select
   **Publish plugin**. If policy attestations include accepting legal terms,
   obtain the confirmation required by the active browser tool before accepting
   them. Do not claim unperformed tests or invent review information.
6. Verify **Publication Version** shows the target version as **Published**.
   A selected draft, successful upload, approval, or GitHub tag does not establish
   publication. Save browser evidence using the active tool's supported method.

Scans and human review may outlast the current turn. Report the exact version,
state, findings, and dashboard URL; keep the dashboard available for follow-up.
Only set up a scheduled follow-up when the user asks for one. On an uncertain
upload result, inspect the version list before retrying.

Finish with the prepared or published version, source commit, validation result,
and any remaining dashboard step. Clearly distinguish **prepared**, **uploaded**,
**under review**, **approved**, and **published**.
