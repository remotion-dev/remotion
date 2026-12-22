# Sign Windows releases

Sign from a trusted release checkout on macOS. The [compositor](../publish.ts)
and [Chromium](../packages/chrome-compile/win-x64/README.md#sign-the-release-zip)
use Azure Artifact Signing and Microsoft RFC 3161 timestamps. The scripts
leave the build outputs and Git checkout unsigned. Neither CI checks nor
the Windows EC2 build need signing access.

## Release machine

Install Python 3.9+, curl, Java 21, Azure CLI and osslsigncode 2.16.
Use a trusted account with the Artifact Signing Certificate Profile Signer
role scoped to the `remotionwindows` profile. Keep credentials and release
inputs outside the checkout. Use a fresh directory for the first setup.

```sh
export SIGNING_DIR="$HOME/.remotion/windows-signing"
mkdir -p "$SIGNING_DIR"
export JSIGN_JAR="$SIGNING_DIR/jsign-7.7.jar"
curl -fLsS --proto '=https' https://github.com/ebourg/jsign/releases/download/7.7/jsign-7.7.jar -o "$JSIGN_JAR"
```

The signer checks the JAR digest before running it. Run `az login` in
the signing tenant before a release. The script obtains a short-lived
token for the signing service and passes it to Jsign through its environment.
Verification uses pinned roots from the [Microsoft PKI repository](https://www.microsoft.com/pkiops/docs/repository.htm).
The release machine must be able to reach the timestamp and revocation services.

## Compositor

Prepare the DLLs once per runtime update on Apple silicon with Xcode command
line tools and the MacPorts x86_64-w64-mingw32 toolchain. The pinned build
uses GCC 15.1.0, binutils 2.44 and MinGW-w64 headers, CRT and winpthreads
12.0.0. Run from the repository root.

```sh
export REMOTION_WINDOWS_RUNTIME="$SIGNING_DIR/runtime"
bash packages/compositor/ffmpeg/prepare-windows-runtime.sh "$REMOTION_WINDOWS_RUNTIME"
```

The script requires a new directory. It checks the source archives, extracts
the Debian POSIX runtimes, and cross-compiles zlib and libvpx. The latter
keeps the encoder and decoder interfaces used by the current FFmpeg build.
Re-export `JSIGN_JAR` and `REMOTION_WINDOWS_RUNTIME` in each release shell.

Run the normal release process. After `set-version.ts` creates the release
tag, `publish.ts` checks `remotion.exe` against that tag and checks the other
15 inputs against [reviewed SHA-256 hashes](windows-signing.json). It signs
a temporary copy and checks the extracted npm tarball before any package
is uploaded. `--list` and `--check` never request signatures.

When changing FFmpeg or a runtime, review the upstream source and build
recipe, check the DLL imports and exports, then update the corresponding
hashes. Before rollout, test FFprobe, the compositor, VP8 and VP9 encoding
and decoding, and a full render on Windows 11 with Smart App Control enabled.
