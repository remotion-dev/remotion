# Sign Windows releases

Sign from a trusted release checkout on macOS. The [compositor](../publish.ts)
and [Chromium](../packages/chrome-compile/win-x64/README.md#sign-the-release-zip)
use Azure Artifact Signing and Microsoft RFC 3161 timestamps. The scripts
keep local build outputs unsigned. The [Windows x64 ZIP](../packages/compositor/ffmpeg/windows-x64-signed.zip)
holds the signed copies separately. Neither CI checks nor the Windows EC2
build need signing access.

## Release machine

Verification needs Python 3.9+, curl and osslsigncode 2.16.
Install Java 21, Azure CLI and Jsign only when signatures are needed.
The signer looks in `~/.remotion/windows-signing/bin` before the system
`PATH`, so tools can be installed locally without changing your shell profile.
For a local Azure CLI, use `~/.remotion/windows-signing/bin/az login`.
Use a trusted account with the Artifact Signing Certificate Profile Signer
role scoped to the `remotionwindows` profile. Keep credentials and release
inputs outside the checkout. Use a fresh directory for the first setup.

```sh
export SIGNING_DIR="$HOME/.remotion/windows-signing"
mkdir -p "$SIGNING_DIR"
export JSIGN_JAR="$SIGNING_DIR/jsign-7.7.jar"
curl -fLsS --proto '=https' https://github.com/ebourg/jsign/releases/download/7.7/jsign-7.7.jar -o "$JSIGN_JAR"
```

The signer checks the JAR digest before running it. It uses the Azure CLI
session to obtain a short-lived signing token and passes it to Jsign through
its environment. Run `az login` in the signing tenant only if sign-in is needed.
Verification uses pinned roots from the [Microsoft PKI repository](https://www.microsoft.com/pkiops/docs/repository.htm).
The release machine must be able to reach the timestamp and revocation services.

## Compositor

Prepare the DLLs only when replacing a runtime or recreating the ZIP.
Use Apple silicon with Xcode command line tools and the MacPorts
x86_64-w64-mingw32 toolchain. The pinned build
uses GCC 15.1.0, binutils 2.44 and MinGW-w64 headers, CRT and winpthreads
12.0.0. Run from the repository root.

```sh
export REMOTION_WINDOWS_RUNTIME="$SIGNING_DIR/runtime"
bash packages/compositor/ffmpeg/prepare-windows-runtime.sh "$REMOTION_WINDOWS_RUNTIME"
```

The script requires a new directory. It checks the source archives, extracts
the Debian POSIX runtimes, and cross-compiles zlib and libvpx. The latter
keeps the encoder and decoder interfaces used by the current FFmpeg build.
The signer uses the paths above by default. For custom locations, export
`JSIGN_JAR` and `REMOTION_WINDOWS_RUNTIME` in each release shell.

## Check before releasing

Use the [sign-windows skill](../.agents/skills/sign-windows/SKILL.md) or run
the check for the intended target from the repository root.

```sh
python3 scripts/sign-windows.py check compositor
# For a separate Chromium release
python3 scripts/sign-windows.py check chromium
```

The compositor check verifies the signed files that match the current inputs.
It skips Azure and the local runtime directory if everything matches.
When signing is needed, the checks request an Azure token without displaying
it, signing files or publishing anything. A successful token request does
not establish permission to sign with the profile.

## Publish the compositor

During a release, `bun set-version.ts <version> --sign-windows` compares the
freshly staged `remotion.exe` and the 15 [pinned inputs](windows-signing.json)
with the signed ZIP. The ZIP's `unsigned.json` records each original file's
length, PE checksum and SHA-256 so the script can reconstruct and hash the
unsigned bytes. Only changed files need new signatures. The script verifies
all 16 signatures before including the ZIP in the release commit. A full match
leaves the archive untouched.

`publish.ts` requires the ZIP and compositor to match the release tag. It
packs the signed binaries with the current package metadata in a temporary
directory and verifies the extracted npm tarball before any upload. Publishing,
retries, `--list` and `--check` never request signatures.

When changing FFmpeg or a runtime, review the upstream source and build
recipe, check the DLL imports and exports, then update the corresponding
hashes. Before rollout, test FFprobe, the compositor, VP8 and VP9 encoding
and decoding, and a full render on Windows 11 with Smart App Control enabled.
