# FFmpeg in the Remotion monorepo

The complete FFmpeg source-build and Rust integration chain lives here:

| Directory  | Purpose                                                                         |
| ---------- | ------------------------------------------------------------------------------- |
| `build/`   | Build FFmpeg, codec libraries, patches, bindings and archives for seven targets |
| `sys/`     | Link FFmpeg and expose the generated C bindings to Rust                         |
| `wrapper/` | Safe Rust API used by the compositor                                            |

`../Cargo.toml` depends on `wrapper/`, which depends on `sys/`, using local Cargo paths. Keep the upstream license notices with these sources.

`packages/lambda-binaries` is already part of the monorepo. It packages Chromium and font layers; the FFmpeg libraries and compositor executable are distributed by the platform-specific `packages/compositor-*` packages. An FFmpeg update does not require changing the Chromium layers.

## Build the compositor

From `packages/compositor`:

```sh
bun build.ts --debug
```

The build downloads only the required target's archive. To use Cargo directly, download the archive first:

```sh
node ffmpeg/download.mjs archives aarch64-apple-darwin
cargo check --locked
```

Replace the target with your Rust target triple. Omit the target to download all seven archives. Neither `bun install` nor the regular TypeScript build downloads FFmpeg assets.

Archives, codec build inputs and test videos are downloaded on demand and checked against the sizes and SHA-256 digests in `assets.json`. All assets are hosted at immutable URLs on `remotion.media`.

`sys/build.rs` extracts the selected archive into Cargo's output directory and uses the checked-in binding for the same target. Bindings are named after their canonical Rust target triples.

## Native AAC

The native build enables FFmpeg's `aac` encoder and omits FDK-AAC. The renderer selects `-c:a aac -aac_coder fast -aac_is 0 -cutoff 18000` at encode time in [the shared audio options](../../renderer/src/options/audio-codec.tsx). Disabling intensity stereo reduces distortion on stereo mixes with the fast coder. Running FFmpeg directly without `-aac_coder fast` uses FFmpeg 7.1's default `twoloop` coder.

Native AAC-LC adds 1024 samples of delay. The renderer preserves that first packet when joining raw ADTS chunks and compensates for it when muxing into MP4, MOV or M4A. Each subsequent chunk includes up to 32 packets of preroll for rate control and two packets after the cut. Keep the [timing constants](../../renderer/src/aac-priming.ts), capture and concatenation code in sync. Do not mix FDK-AAC chunks with native AAC chunks.

Run `node test-ffmpeg.mjs` in the build directory to check the encoder selection. Run the renderer's AAC priming and extra-frame tests, then the integration tests in `packages/it-tests/src/ssr/seamless-aac.test.ts` and `render-media-sample-rate.test.ts` with the rebuilt compositor. A recipe change takes effect in distributed binaries only after rebuilding the platform archives and compositor packages.

## Windows releases

Local builds leave the unsigned files in `packages/compositor-win32-x64-msvc`.
Releases reuse matching binaries from [the signed ZIP](windows-x64-signed.zip).
The ZIP includes six replacement runtime DLLs. The replacement zlib removes
the dependency on `msvcr100.dll`. See the [Windows signing instructions](../../../scripts/windows-signing.md)
when changing these files.

## Rebuild FFmpeg

Run the existing build recipe from `packages/compositor/ffmpeg/build`:

```sh
node ../download.mjs buildInputs
node clean.mjs
node compile-ffmpeg.mjs
node generate-bindings.mjs
node zip.mjs
node test-ffmpeg.mjs
```

The required system dependencies and target arguments are in the CI configurations. macOS builds run in `.github/workflows/ffmpeg.yml`; Linux GNU/musl and Windows GNU builds run in `.circleci/config.yml`. The CircleCI project must be enabled for `remotion-dev/remotion` before collecting a new seven-platform set. The Dockerfiles preserve the ARM build environments. Each job outputs `ffmpeg.tar.gz`, containing FFmpeg, shared libraries, headers and `bindings.rs`.

CircleCI runs the FFmpeg workflow only for explicit API or web app triggers (`pipeline.trigger.type == "api"`). To run it, select the desired branch in CircleCI and click **Trigger Pipeline**. No parameters are needed. The equivalent API request is:

```sh
curl --fail-with-body \
  --request POST \
  --header "Circle-Token: $CIRCLE_TOKEN" \
  --header 'Content-Type: application/json' \
  --data '{"branch":"<branch>"}' \
  https://circleci.com/api/v2/project/gh/remotion-dev/remotion/pipeline
```

Pushes, pull requests and schedules skip this workflow. Select the same source commit used for the macOS build before collecting the full artifact set. See [CircleCI's trigger types](https://circleci.zendesk.com/hc/en-us/articles/53583308229147-Migrating-from-pipeline-trigger-source-to-pipeline-trigger-type) for the API and web app mapping.

The small `build/Cargo.toml` intentionally uses a pinned upstream binding generator. It is separate from the compositor's local pre-generated bindings: using `sys/` here would require the archive that this step is generating. Its `Cargo.lock` is retained for reproducibility.

## Update all targets together

Collect the seven artifacts for one successful source commit:

```sh
node packages/compositor/ffmpeg/collect-artifacts.mjs --sha <full-source-sha>
```

This requires `gh` authentication and CircleCI access (`CIRCLE_TOKEN` if required). The collector verifies both providers built the same SHA and produces a directory containing the seven archives, `MANIFEST.json` and `SHA256SUMS`.

Upload the seven archives to a new immutable directory on `remotion.media`, then import them:

```sh
node packages/compositor/ffmpeg/import-artifacts.mjs <artifact-directory> <immutable-https-base-url>
cd packages/compositor
bun run build-all
```

The importer verifies the complete local set, checks the hosted copies, updates the manifest and regenerates the seven checked-in bindings. It leaves the archives in the ignored cache. Commit the manifest, bindings and rebuilt platform packages together in one PR. Future artifact imports record the monorepo source commit and CI provenance in `assets.json`.

## Further simplification

- Move the five CircleCI builds to GitHub Actions to remove the second provider and most of the collector. Preserve the GNU/musl baselines, macOS deployment target, Windows MSVCRT linkage and runtime tests when doing so.
- Replace the upstream binding-generator crate with a small direct bindgen invocation. Do this separately and compare all seven generated bindings before adopting it.
- Remove the unused bindgen callbacks and build dependencies from `sys/`: it consumes checked-in bindings and never invokes bindgen. Keep the generator dependencies in `build/`, which does generate bindings. Audit the remaining upstream features against compositor usage separately.
