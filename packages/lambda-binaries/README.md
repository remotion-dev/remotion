# @remotion/lambda-binaries

Private workspace package for building and publishing Remotion Lambda layers. It is not published to npm.

The tooling was imported from [`remotion-dev/lambda-binaries`](https://github.com/remotion-dev/lambda-binaries/tree/3bf7dedd3a626f9ba4438741dac8c0391de76b07). [`binaries.json`](binaries.json) pins the Chromium version and source commit, the layer archive URLs, their sizes, and their SHA-256 checksums. Version 25 contains Chromium 159.0.8154.112.

## Customize layers

Install the monorepo dependencies with `bun install`, then run these commands from `packages/lambda-binaries`. Bun, `unzip`, `zip`, and `du` are required.

```sh
bun run download
# Edit files in layers/chromium, layers/fonts, layers/emoji-apple,
# layers/emoji-google, or layers/cjk.
bun run size
bun run zip
```

The ZIP files appear in `out/` and preserve the layout expected by AWS Lambda. Follow the [custom-layer documentation](https://www.remotion.dev/docs/lambda/custom-layers) to deploy them to your own account.

`bun run download chromium fonts` downloads selected layers. Downloads are verified before extraction and cached in `.cache/`. Existing layer directories are preserved so rerunning the command does not overwrite customizations. To restore a layer, remove its directory under `layers/` and rerun the download command.

The checked-in `fonts.conf` is copied into the fonts layer when it is first extracted. Edit `layers/fonts/fonts.conf` for local customizations. The Noto Sans license is retained both in the font archive and in `licenses/NotoSans.txt`.

`layers/`, `.cache/`, and `out/` are ignored by Git. Neither `bun install` nor the regular monorepo build downloads or packages binaries.

## Maintain the hosted layers

The maintained Chromium build recipes are in [`../chrome-compile`](../chrome-compile). `build-chrome.sh` preserves the original historical Amazon Linux 2023 ARM64 recipe and is not run by any package script.

1. Run `bun run download` in a clean checkout to stage the current layers. Check any existing files before reusing them. The download command preserves local changes.
2. Verify the [Lambda ARM64 browser archive](../chrome-compile/lambda-arm64/README.md). Start with an empty `layers/chromium/` directory to avoid keeping old libraries. Put `headless_shell` in `bin/chromium` and keep it executable. Put `libEGL.so`, `libGLESv2.so`, `libvk_swiftshader.so`, `libvulkan.so.1` and `vk_swiftshader_icd.json` alongside it. Put the other libraries in `lib/`. Check file permissions and compare the contents of all five layers with the previous release.
3. Increment the binary version in `binaries.json` independently of the npm version. Set `chromiumVersion` and `sourceCommit` to the Chromium tag and its full Git commit. Set `baseUrl` to a new `https://remotion.media/lambda-binaries/v<version>` prefix.
4. Run `bun run zip` and record the byte size and SHA-256 of each ZIP in `binaries.json`. [Check the deployment size](../chrome-compile/UPGRADE-CHECKLIST.md#4-real-lambda-invocation-and-deployment-size) using uncompressed ZIP entries for the function, both emoji configurations and any extensions. Keep these exact ZIPs through publication. Repacking can change their hashes.
5. Upload the five archives to the new R2 prefix and verify the public downloads. With credentials for the publishing account (`678892195805`), run `bun run upload --test` to stage them in the Frankfurt S3 bucket. The script checks the account and the five ZIPs, reuses objects with matching SHA-256 checksums and refuses to overwrite existing objects.
6. From `packages/lambda`, run `bun src/admin/make-layer-public.ts --region=eu-central-1`. The publisher reads the license metadata from the manifest and checks the Lambda checksum and size before granting access. Verify each returned layer version and its policy. Test a fresh function and site in the rendering account using those exact versions.
7. After Frankfurt passes, run `bun run upload` from this package and `bun src/admin/make-layer-public.ts --skip=eu-central-1` from `packages/lambda`. Combine the returned versions for all regions in [`hosted-layers.ts`](../lambda/src/shared/hosted-layers.ts). Rebuild the function manifest and verify a deployment using the updated references. Keep previous archives and layer versions available for rollback.
