# Chrome 159.0.8154.112 validation

December 22–23, 2026 · [PR #14594](https://github.com/remotion-dev/remotion/pull/14594) · [Upgrade checklist](UPGRADE-CHECKLIST.md)

The tests used local workspace packages based on Remotion 4.0.551. The previous local browser was 158.0.8127.2. The public Lambda layers still used 157.0.8080.0. These are separate controls.

Compare the [previous Lambda output](https://remotion.media/chromium-validation/159.0.8154.112/lambda-157.png), the [Chrome 159 output](https://remotion.media/chromium-validation/159.0.8154.112/lambda-159.png) and the [three-chunk video](https://remotion.media/chromium-validation/159.0.8154.112/chunks-159.mp4). The stills show the actual pixel values read from the canvas and the fonts loaded on Lambda.

## Build and package checks

| Input                  | Revision                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Chromium               | [320e043c27115e490236803d38a3bac84239eff5](https://chromium.googlesource.com/chromium/src/+/320e043c27115e490236803d38a3bac84239eff5) |
| V8                     | 15.9.128.73, `ac27cdef9f6b34eb0df0842974001cc4fcca4dbc`                                                                               |
| ANGLE                  | `a7c669049dfa4981aa817c3132148d7e765645e2`                                                                                            |
| depot_tools            | `4f03b64de807e57fa0c1168cb3e272237bc21511`                                                                                            |
| LLVM                   | `llvmorg-24-init-17044-gc3223914-1`                                                                                                   |
| Rust                   | `96a18bf5ffa2b24f9cf3d1c731a9eb121c1acad9-4`                                                                                          |
| Remotion capture patch | v3, SHA-256 `5013890c48cb4e517a50409275b91b6ef14b197c4037e5417fc320aff2e94aba`                                                        |

The [per-target recipes](README.md) contain the GN arguments. The production settings include `is_debug = false`, `dcheck_always_on = false`, `proprietary_codecs = true` and `ffmpeg_branding = "Chrome"`. Both generic Linux builds enable OpenGL and SwiftShader. Both Amazon Linux builds keep ANGLE OpenGL disabled.

On Linux, disabling VR together with OpenXR avoids an unresolved data target. The builds use Chromium's own revision generator. The previous local edit to `lastchange.py` produced an all-zero revision. The Amazon Linux x64 SDK also added deprecation warnings to the Expat APIs used by two Skia parsers. The build keeps the compatible APIs and scopes the warning exception to those translation units.

On macOS the build used an M4, macOS 26.6.2, Command Line Tools 26.6, SDK 26.5 and deployment target 13. The non-official build initially used Chromium's dummy revision. Setting `use_dummy_lastchange = false` fixed the header and DevTools revision. On a second M4 running macOS 15.7.9 all 4,899 file hashes and eight Mach-O signatures verified. The public download installed from a path containing spaces next to the old cache. The new marker was `159.0.8154.112-remotion-v3`. Reopening the cache required no download.

Windows Server 2025 used Visual Studio 18.13.2, MSVC 14.52.37025 and Windows SDK 10.0.28000. Seven vendor hashes changed. All ten vendor binaries matched their respective installed SDK or Visual Studio copies, passed Authenticode and SignTool, and passed a second verification of the signer, timestamp and revocation status on macOS. Compared with the previously pinned DLLs, no changed DLL lost an export or added a library dependency. Azure signed and timestamped the six Remotion files. All 16 signatures verified on Windows after signing. The signed archive is 138,398,967 bytes with SHA-256 `bbca835d51a9256c5a4cc233346f63210d54507de7505d1fc2aeb383d46ce350`.

### Archive sizes

All sizes are in bytes. The [manifest](artifacts.json) has the committed URLs and SHA-256 hashes. The comparison uses the previous published ZIP for each platform, including the separately built 158 Amazon Linux browser. Lambda's last hosted layer used 157.

For all six browsers, the local archive, public download, fresh installation, renderer URL, recipe and published checksum table agreed. The test checked the ZIP entries, executable permissions, shared libraries and actual browser version. For all four font and emoji layers, the extracted files and permissions match v24. Packaging changed the ZIP hashes.

| Target             | 159 executable | 159 unpacked |     159 ZIP | ZIP change from 158 |
| ------------------ | -------------: | -----------: | ----------: | ------------------: |
| linux-x64          |    246,693,096 |  252,572,795 | 107,523,145 |              +7,260 |
| linux-arm64        |    215,682,264 |  233,909,355 | 101,297,653 |            +605,551 |
| amazon-linux-x64   |    245,730,696 |  256,653,107 | 109,344,502 |             +47,801 |
| amazon-linux-arm64 |    176,033,144 |  198,975,955 |  84,760,366 |            -883,128 |
| mac-arm64          |    310,573,456 |  479,729,135 | 150,101,239 |          +2,947,771 |
| win-x64            |    261,683,888 |  319,176,255 | 138,398,967 |            +963,470 |

## Native renders

The [testbed](../example/src/BrowserTestRoot.tsx) renders fonts, Three.js effects, H.264 and H.265, then WebGL and WebGL2. The two videos contain 3,600 frames at 1280×720 with 120 seconds of AAC, and 120 frames at 1920×1080 respectively. These are wall-clock measurements from individual runs on different machines. All used local workspace packages.

| Platform                | Concurrency | Browser test | HTML-in-canvas | Capture    |
| ----------------------- | ----------: | -----------: | -------------: | ---------- |
| macOS 15 ARM64          |           2 |     111.69 s |         8.36 s | POSIX      |
| Windows Server 2025 x64 |           6 |     110.07 s |         8.29 s | Screenshot |
| Ubuntu 22.04 x64        |           6 |     107.96 s |         6.84 s | POSIX      |
| Ubuntu 22.04 ARM64      |           6 |      94.05 s |         6.98 s | POSIX      |
| Amazon Linux 2023 ARM64 |           6 |      90.97 s |         7.66 s | POSIX      |
| Vercel Sandbox x64      |           2 |     249.48 s |        18.37 s | POSIX      |

The output checks decode both files, verify the stream lengths and sample the audio. A per-frame scan checks both video panels for all 900 codec frames. Every full run above had 900 distinct frames in the GPU section and 120 distinct frames in the changing-size canvas animation. The first font frame has zero opacity by design.

### Google binaries

Both modes were available in the [Chrome for Testing manifest](https://googlechromelabs.github.io/chrome-for-testing/known-good-versions-with-downloads.json) for Linux x64 and ARM64, macOS x64 and ARM64, and Windows x64. All ten downloads responded. With each browser, the smoke test rendered frames 30–89, 905–964, 1810–1869 and 2705–2764, then the full 120-frame canvas animation. All 50 files decoded with the expected frame counts. The stock browsers used ordinary screenshots.

**Intel macOS limitation.** Both Intel binaries ran under Rosetta on an M4. The default Intel Headless Shell produced all 120 distinct canvas frames. Intel Chrome for Testing intermittently captured the background alone on early frames, including after the bundle rebuild. A 16-frame control reproduced this on 158. Changing the screenshot format or choosing SwiftShader did not reliably prevent it. Prefer the default shell for this composition. Two 120-frame runs with `--concurrency=1 --image-format=png` produced all 120 distinct frames each. A separate emulated shell launch exceeded 25 seconds and passed on retry. A native Intel machine was unavailable.

## Linux GPU support

[Issue #11282](https://github.com/remotion-dev/remotion/issues/11282) requires ANGLE's OpenGL backend on generic Linux. Each recipe now checks both resolved GN flags after the headless configuration import. Chrome 159 links ANGLE statically. The adjacent stub `libEGL.so` does not export `eglQueryString`, including in Google's control. Testing the stub in isolation therefore fails.

Chromium [queries the client extensions](https://chromium.googlesource.com/chromium/src/+/320e043c27115e490236803d38a3bac84239eff5/ui/gl/gl_bindings.cc) with `EGL_NO_DISPLAY`. Its [display selection code](https://chromium.googlesource.com/chromium/src/+/320e043c27115e490236803d38a3bac84239eff5/ui/gl/init/gl_display_initializer.cc) requires `EGL_ANGLE_platform_angle_opengl` to select OpenGL over EGL. The runtime checks verified the selected backend and read pixels back from WebGL and WebGL2.

- On Cloud Run in `us-central1`, the public Linux x64 ZIP and Google's control both passed `bunx remotion gpu --gl=angle-egl`. The device was NVIDIA L4, driver 580.196.07. ANGLE reported OpenGL ES 3.2 on NVIDIA. Both contexts returned RGBA `[51, 102, 204, 255]`. All 60 Three.js frames from 905 through 964 were distinct.
- Ubuntu 22.04 x64 and ARM64 selected Mesa llvmpipe with `--gl=angle-egl`. This exercises the OpenGL backend in software. Only the L4 run establishes NVIDIA acceleration.
- With no GPU, an unmodified Chrome 159 launch could lose WebGL in both browser modes. Remotion 4 opts into the [SwiftShader fallback](https://chromium.googlesource.com/chromium/src/+/main/docs/gpu/swiftshader.md) when no renderer was selected. This carries a security tradeoff. Use trusted content and review the [OpenGL options](../docs/docs/open-gl.mdx). The explicit backend settings remain available.

## Media and capture

The [green-row reproducer](https://github.com/remotion-dev/remotion/issues/14255) decodes H.264 in software and uploads the resulting WebCodecs `VideoFrame` with `texImage2D`. A middle-row sample alone misses the failure. On macOS, Chrome 158 returned RGB `143,224,133` or `150,221,141` on the bottom row at 1280×720 and 1344×768. The Frankfurt Lambda control reproduced the same error. The 1920×1080 control was gray. [Chromium issue 598253886](https://issues.chromium.org/issues/598253886) tracks the upstream fix.

The browser fixtures exercised real HTML media decoding, WebCodecs pixels and timestamps, AAC samples, VP8, VP9, Opus and supported encoder round trips. The H.264 fixture uses limited-range BT.709 and variable frame timing. For synchronization, a separate 30 FPS composition trims the first six frames and loops a 48-frame section twice. The video flashes and 1 kHz audio bursts must start at output frames 9, 39, 57 and 87. The checks decode the exported file and compare all 96 video frames and 153,600 audio samples per channel.

The variable-frame-rate synchronization check passed through `<Video>`, `<OffthreadVideo>` and `<Html5Video>` in the custom 158 and 159 shells and both 159 Google browsers on Apple Silicon. Each of the four bursts aligned exactly. With the default Mac shell, HEVC and hardware-preferred H.264 encoding were unavailable. With Metal selected, both HEVC decoding and the requested H.264 encoder configuration produced output. A successful hardware preference request alone does not identify the actual encoder.

### Combined seek

The Intel macOS shell under Rosetta exposed two races. The renderer could observe a ready page before React committed a seek or before the fallback `<Img>` registered its decode handle. Six of 240 frames had a blank H.265 panel in the original render. The first fix waited for React to commit before releasing the handles. The same 240 frames and a full 900-frame codec run at concurrency four passed.

On December 23, the render bundle switched to a single `flushSync()` call for the frame, video flag and audio flag. In a React 18.3.1 comparison, flushing the frame alone briefly paired the new frame with the old video flag on all 20 transitions. Flushing both updates together produced one commit per transition on React 18.3.1 and 19.3.1. The separate `<OffthreadVideo>` fix still waits for the child image to mount.

The combined seek passed the 240-frame Rosetta reproduction with no blank panels. Ten local runs exercised 2,940 seeks with repeated frames, backward seeks, changes to the attempt number and audio-only transitions. They included the previous renderer with the new bundle and the new renderer with the previous bundle. Existing bundles retain their original seek behavior until rebuilt. Every export matched the decoded pixels of the 30-frame numbered HEVC control. A separate three-chunk render preserved all 96 frames and 153,600 audio samples per channel, with the flashes and bursts aligned.

### Mac comparison

On the M4, eight pairs of launches alternated which version ran first, after one warm-up pair. The median `openBrowser()` time was 96.6 ms on 158 and 96.0 ms on 159. Median elapsed time from launch through listing compositions and capturing a PNG was 740.0 ms and 760.3 ms respectively. Each run used a new browser process with the binary already installed. Every matching pair produced byte-identical PNGs, alternating between scales one and two.

On the same M4 with concurrency two, the full 1280×720 render took 111.06 s on 158 and 111.69 s on 159. Decoded audio and 2,700 of 3,600 frames matched exactly. The remaining 900 frames contain a Three.js orb whose `MeshDistortMaterial` uses elapsed wall time. The minimum full-frame SSIM was 0.988452. Holding the material's clock at 2.5 s in an isolated control bundle produced **900 of 900 identical decoded frames** with 900 distinct images per browser. The 120-frame HTML-in-canvas MP4 files were byte-identical.

Nested canvas, pixel density at scales one and two, motion blur, asynchronous bitmaps, WebGL, the CRT effect and the docs examples were checked visually. `ElementImage` has no usable width or height in these builds. The WebGL examples now allocate and upload the texture at the drawing buffer size. The CRT example applies the tint on a separate canvas.

With explicit `--gl=angle` or `--gl=swangle`, the two WebGPU examples produced matching pixel hashes on both custom builds for each selected backend. **Known failure** with neither option on macOS, Headless Shell can throw a texture-copy error or produce transparent output. Google's shell also reproduced this. Chrome for Testing passed. Use the [documented GPU settings](../docs/docs/webgl.mdx) for WebGPU in Remotion 4.

Run the repository [pool probe](mac-arm64/probe-fast-path.py) against the unpacked browser. Check the raw published bytes, release the slot, destroy the pool and check file cleanup. The video comparisons exercise POSIX shared memory, file-backed pools and PNG screenshots with the same frames. They cover 644×362, 643×361, 966×543 and 3864×2172, plus ProRes alpha. Lossless tests require zero different decoded samples. JPEG is lossy. On Linux x64 the mean absolute channel error was 0.305 on the 0–255 scale, with a maximum of 87.

Windows correctly reported the private capture capability as unavailable. Ordinary screenshot capture, video, stills, sequences, cancellation, timeout and recovery passed. Windows has no shared-memory capture backend.

On both generic Linux architectures, the tests included 1 GiB, 64 MiB, 32 KiB and absent `/dev/shm`. With no shared memory and only 72 MiB of temporary storage, a media render failed with ENOSPC. A 128 MiB retry passed. The low-space case is an expected resource failure.

Two simultaneous high-resolution video sources stressed the compositor separately from browser decoding. With a 6 GiB cgroup, two tabs and 512/256 MiB video/media caches, Linux x64 took 7.28 s at 4K and 37.24 s at 8K on 158. The same 30-frame tests took 7.06 s and 39.20 s on 159. Peak usage fell from 5,014,659,072 to 4,845,006,848 bytes. These are individual runs.

On ARM64, the same pair of tests took 6.15 s and 30.77 s on 158, then 6.09 s and 32.62 s on 159. The cgroup peak fell from 5,325,279,232 to 5,029,437,440 bytes. On the M4 the times were 4.22 s and 18.47 s on 158, then 4.30 s and 16.35 s on 159. The 8K Linux runs were about 5–6% slower in these samples. Concurrent work on the hosts varied. Treat the timings as a capacity check.

## Docker

The public downloads installed through the local CLI in [the test images](../dockerfiles). The only render command changes were verbose logs and a concurrency limit of five. The checks verified the version marker and executable hash inside each image, both complete videos, POSIX capture and the FFmpeg `remotionshm` and `-pool_dir` arguments.

| Dockerfile                | glibc | Node    | x64         | ARM64  |
| ------------------------- | ----- | ------- | ----------- | ------ |
| `Dockerfile.ubuntu22`     | 2.35  | 20.20.2 | Passed      | Passed |
| `Dockerfile.ubuntu24`     | 2.39  | 20.20.2 | Passed      | Passed |
| `Dockerfile.debian`       | 2.36  | 22.24.0 | Passed      | Passed |
| `Dockerfile.al2023-arm64` | 2.34  | 18.20.8 | Unsupported | Passed |

Both generic shells require glibc 2.35. The generic ARM64 executable failed on the glibc 2.34 Amazon Linux build host as expected. The separate Amazon Linux build covers that system. The compositor's highest imported glibc version was 2.35 on x64 and 2.25 on ARM64. The corresponding values for `libavcodec.so` were 2.29 and 2.17. The tests exercised FFmpeg 7.1 and the compositor's H.265 fallback.

The ARM64 Amazon Linux archive includes `libgcc_s-14-20250110.so.1`, which imports `_dl_find_object@GLIBC_2.35`. The Amazon Linux 2023 system libc provides the backport. Both `ldd -r` and a launch with the bundled library preloaded and immediate binding succeeded. A normal launch loads the system `libgcc_s.so.1`.

**Nix** failed during setup on ARM64 because the package set no longer contains `nixpkgs.nodejs-18_x`. This optional image installs system Chromium and cannot validate the Remotion ZIP. The supported image matrix is the release gate.

## Lambda

The [v25 manifest](../lambda-binaries/binaries.json) pins all five archives. A clean download, extraction and repack verified their contents. In Frankfurt, the first deployment used fonts 72, Chromium 73, Apple and Google emoji 34 and CJK 34. The tests used Node.js 24 on ARM64 in a separate AWS account with a 240-second timeout and 4 GiB of temporary storage. No private layer grants were needed.

### Deployment size

The December 22 deployments used the following **uncompressed sizes in bytes**, including the function. Chromium accounts for 198,975,955 bytes. Fonts add 1,963,674. Google emoji and CJK add 4,991,984 and 14,752,100 respectively. Apple emoji adds 8,977,264 and replaces both Google emoji and CJK. The function accounts for 17,380,042 bytes. The measured ARM64 Insights extension adds 9,713,125 bytes.

| Configuration                  | Function and layers | Remaining under 262,144,000 |
| ------------------------------ | ------------------: | --------------------------: |
| Google emoji and CJK           |         238,063,755 |                  24,080,245 |
| Google emoji, CJK and Insights |         247,776,880 |                  14,367,120 |
| Apple emoji                    |         227,296,935 |                  34,847,065 |
| Apple emoji and Insights       |         237,010,060 |                  25,133,940 |

All four configurations deployed and rendered. The Apple plus Insights check ran in Northern Virginia with `runtimePreference: 'apple-emojis'`. The other three ran in Frankfurt. The probe verified the expected glyphs, Chromium's full version, WebGL and WebGL2 SwiftShader readback, H.264, AAC, VP8, VP9 and Opus. For #14255 the previous version produced RGB (143, 224, 133) on the bottom WebGL row for both 1280×720 and 1344×768. The new version returned (200, 200, 200) in the middle and on the bottom in WebGL and 2D for both resolutions and the 1920×1080 control.

The December 23 local rebuild with the combined seek added 154 bytes to the function, bringing it to 17,380,196 bytes. The largest configuration now leaves 14,366,966 bytes free. All 23 regenerated manifests reference the same 115 layer versions.

### Regional publication

After the Frankfurt tests, the release reused the five matching S3 objects in Frankfurt and staged 110 new objects in the other 22 regions. Each region published its own layer versions. The [hosted references](../lambda/src/shared/hosted-layers.ts) use the versions returned by AWS.

For each of the 115 objects, S3 and Lambda both returned the archive's exact SHA-256 and size. Every layer had the expected architecture, runtime and description. Each public permission granted only `lambda:GetLayerVersion` on that version. All 23 regenerated function manifests matched the function ZIP digest and the layer ARNs for the default, CJK and Apple emoji preferences. The Chromium layer is version 73 in Frankfurt and 45 in Northern Virginia.

Fresh functions using the hosted references rendered the same site in both regions. The 3,600-frame test took 30.18 s in Frankfurt and 39.83 s in Northern Virginia. Both had 20 chunks, 120 seconds of AAC, 900 distinct GPU frames and no blank video panels. All decoded audio and 2,701 frames matched exactly across regions. All 899 differing frames were in the wall-clock-driven Three.js section. The separate 120-frame canvas video, 90-frame codec clip and 60-frame chunk test matched frame for frame. The Apple and Google probe images each matched their Frankfurt originals byte for byte.

The first regional test wrapper buffered the progress stream to collect the log tail. This caused a 30-second client timeout in both regions. Both renders completed. Their S3 progress records, outputs and decoded frames verified. Repeating the tests with the normal streaming client delivered progress and final results in both regions. Only the short probes need the verbose Lambda log tail.

### Frankfurt renders

The 6 GiB function rendered H.264 with `concurrencyPerLambda: 2`, CRF 18 and `yuv420p`. The full test used JPEG, 180 frames per Lambda and 512/256 MiB video and media caches. The canvas render used PNG and 40 frames per Lambda. The timings below use `timeToFinish` from the streaming API.

| Composition                     | Memory | Frames | Chunks |    Time |
| ------------------------------- | -----: | -----: | -----: | ------: |
| `browser-test`                  |  6 GiB |  3,600 |     20 | 43.18 s |
| `html-in-canvas`                |  6 GiB |    120 |      3 | 14.74 s |
| `html-in-canvas`                |  2 GiB |    120 |      3 | 25.11 s |
| Codec section, frames 1800–1889 |  2 GiB |     90 |      3 | 23.09 s |
| Moving circle and rectangle     |  6 GiB |     60 |      3 |  7.63 s |

The full video and AAC track both lasted 120 seconds. All 900 GPU frames were distinct. Both codec panels remained visible. The 2 and 6 GiB canvas videos had identical decoded audio and video. The synthetic clip had the expected position on every frame, including both sides of frames 20 and 40. Thirty lossless frames matched PNG exactly. The JPEG comparison measured a mean absolute channel error of 0.374, a maximum of 78 and PSNR of 45.21 dB.

Cold and warm two-frame invocations took 5.48 s and 1.26 s with 575 ms of additional cold initialization. Shorter probes kept the file backend and FFmpeg arguments together in the Lambda log tail. The capture path and FFmpeg pool directory matched. The paths are abbreviated here.

```text
Remotion shared-memory capture uses the file backend in <temp>
[prespawnFfmpeg()] ... -f,remotionshm -video_size,644x362 -framerate,30/1 -control_fd,0 -ack_fd,1 -pool_dir,<temp> -i,remotion ...
```

### 8K source frames

This stress test used two copies of one 7680×4320 source, offset by three frames, rendered side by side at 1280×720. Every input frame contained a number encoded as pixels. FFmpeg independently decoded the input and output markers. The test used two tabs, two video threads and a 256 MiB media cache.

- **Failed at 512 MiB of OffthreadVideo cache.** On ARM64 Amazon Linux, Chrome 158 matched 49 of 60 frame numbers and 159 matched 50. Screenshots and a single tab also failed. On real Lambda, 157 and 159 both missed the same four of 24 numbers. A 4K control passed.
- **Passed at 1 GiB.** With a 6 GiB memory limit, 158 and 159 matched all 60 numbers on the host. Four consecutive renders in a warm Lambda matched all 96 numbers on each of 157 and 159. This is a cache-sensitive failure shared with earlier releases. See the [related compositor history](https://github.com/remotion-dev/remotion/issues/10161) and [cache guidance](../docs/docs/troubleshooting/no-frame-found-at-position.mdx). Keep the guidance and investigate compositor eviction separately.
- **Temporary storage.** A separate diagnostic wrapper sampled free blocks every 25 ms. On 159 the four-render run reached 5,393 MiB of memory and retained at least 3,544,506,368 bytes of free space. On 157 the corresponding numbers were 6,134 MiB and 3,345,469,440 bytes. Some space stayed allocated between invocations on both versions. No render directories or capture pools remained. The wrapper was only used for measurement.

## Vercel Sandbox

The test used a fresh `template-vercel` sandbox in `iad1` with Node 24.24.0, four vCPUs and 8 GiB RAM. Local packages and pinned workspace dependencies installed the public Amazon Linux x64 build. The base system uses glibc 2.34. The patched compositor uses its bundled glibc 2.35 interpreter and libraries. Unmodified Amazon Linux 2023 x64 remains unsupported.

The first bundle upload failed when the SDK tried to create a nested public directory before its parent. Creating the parent allowed the full render to proceed. The PR removes the separate directory creation step. The SDK creates the parents as it writes the files. A separate fresh sandbox passed initial and repeat uploads, including nested Unicode paths and spaces.

At concurrency two with default caches, the full 3,600-frame test took 249.48 s. Both video halves passed inspection for all 900 codec frames, including the H.265 fallback. The 120-frame HTML-in-canvas render took 18.37 s. The still, WebGL and WebGL2 readbacks, codec probe and PNG comparison passed. FFmpeg used `remotionshm` and `-pool_dir`. Peak memory was 5,902,839,808 of 8,589,934,592 bytes with no OOM events. After rendering, all 4,405,850,112 bytes of `/dev/shm` and 65,432,997,888 bytes of disk were available. The test used no snapshots or Blob outputs. The sandboxes were stopped.

## Studio, Player and upstream regressions

- The [original #12369 revision](https://github.com/remotion-dev/remotion/commit/2527735f88046fba5f175422ca9bbbc517b6b071) kept its zero-scale transitions and two-second premount. On Apple Silicon with Metal, Chrome for Testing 159 played from frame 210 through 1799 in Studio and Player and sought back to 534, 275 and 210. At concurrency one, all 1,619 JPEGs from frame 181 through 1799 matched byte for byte between Google's 159 shell and ours. This includes both transitions at 275 and 534–537. Our shell also rendered the current composition from 0 through 1607. Both versions passed Player playback and seeking on our shell.
- The current Player and Studio passed Playwright playback and seeking. Separate runs of Chrome for Testing under direct DevTools control intermittently crashed in the current Studio composition. One reported an allocation failure. In a 2.5 s nested canvas playback sample, live large allocations before GC were about 2,530 MiB on 158 and 2,639 MiB on 159. They fell to 14 and 15 MiB after GC. Omitting capture in a diagnostic run removed this growth. [Nested canvas memory pressure](https://issues.chromium.org/issues/586591446) remains an upstream risk.
- With DevTools Network tracking on, 32 fetched 2 MiB blobs remained live on both 158 and Google's 159 after URL revocation and GC, even with zero response-cache limits. The frame proxy's byte-buffer path retained zero. Keep the workaround and request tracking. Redirect, 404, 503 and aborted-request diagnostics still worked. Review other repeated `Response.blob()` consumers, including Three.js loaders, separately.
- Chrome for Testing 159 and the custom 159 shell on Metal each passed 1,330 Chromium web-renderer tests with 28 skipped, plus the 108-test HTML-in-canvas run. The full run took 287 native screenshots. A separate run of our shell with `--use-gl=angle` passed all 1,330 too. Launching the shell in Vitest without GPU flags failed the same 64 tests on 158 and 159, including adapter availability and screenshot comparisons. Keep the Metal setup for the native test suite.
- The V8 [object-literal regressions](https://github.com/remotion-dev/remotion/issues/12680) passed all eight return-value checks on the custom Mac build with and without the regression flags. The [WebGL context-loss case](https://issues.chromium.org/issues/575053149) crashed 158 and survived 159 under both Metal and SwiftShader. A separate restore and pixel readback succeeded on both 159 backends.

## Reproduction and release decision

These commands exercise the public download and the testbed from a clean checkout. For a browser comparison, pass the unpacked executable with `--browser-executable` and keep the composition bundle, concurrency and machine fixed. Run the EGL command on the GPU host.

```sh
bun install
bun run build
bun run stylecheck
(cd packages/chrome-compile && bun run download)
(cd packages/lambda-binaries && bun run download && bun run zip)
(cd packages/lambda && bun run makeruntime)
(cd packages/example && bun run bundle)
(cd packages/renderer && bun run test)
(cd packages/it-tests && bun run test && bun run testssr)
(cd packages/docs && bun run build-docs)

cd packages/example
bunx remotion browser ensure
bunx remotion gpu --gl=angle-egl
bunx remotion render src/browser-test-entry.ts browser-test out/browser-test.mp4 --concurrency=2 --log=verbose
bunx remotion render src/browser-test-entry.ts html-in-canvas out/html-in-canvas.mp4 --concurrency=2 --log=verbose
ffprobe -v error -show_entries stream=codec_name,duration,nb_frames out/browser-test.mp4
ffmpeg -v error -xerror -i out/browser-test.mp4 -f null -
```

Use the [Docker matrix](../dockerfiles/README.md), [Lambda packaging procedure](../lambda-binaries/README.md) and [render checks](UPGRADE-CHECKLIST.md) for the other environments. Layer publishing is a separate release step. Repeating the render checks does not require publishing any new layers.

- **Passed.** The build completed 78 tasks, and style checks completed 273 tasks. Local package checks passed 1,962 tests across core, Player, Lambda client, Lambda, docs, web renderer, CLI, renderer and the example. The two Linux view-capture tests and the Windows command-shim test were skipped on macOS. The rendering integration suite passed 45 tests and the SSR suite passed 32 with one skipped. The production docs build generated 1,443 pages.
- **Proceed with the existing limitations.** The [8K cache failure](#8k-source-frames) reproduced on earlier browsers. Keep the 1 GiB workaround for this fixture. Retain the frame proxy's byte-buffer workaround for [DevTools blob retention](https://chromium-review.googlesource.com/c/chromium/src/+/8451629). The [nested canvas memory issue](https://issues.chromium.org/issues/586591446), [Rosetta capture limitation](#google-binaries) and [Mac WebGPU configuration](#mac-comparison) remain relevant. Use explicit GPU settings for the affected Mac cases.
- **Not run.** There was no physical Intel Mac or Windows 11 desktop with Smart App Control. Rosetta and Windows Server 2025 covered rendering. Authenticode verification does not measure Smart App Control reputation. The optional Nix image and unpatched Amazon Linux x64 are outside the supported Docker targets.
- **Cleanup.** Both rendering regions were rechecked after deleting 11 temporary functions, two sites and 86 test render prefixes. The Cloud Run GPU job and Vercel sandboxes were removed or stopped. All six EC2 instances terminated. The empty Mac dedicated host is in a single-host group with automatic release enabled.

### Rollback

The [previous browser manifest](https://github.com/remotion-dev/remotion/blob/d9fb361ac555a96e66a68ebbf2829d045415e8cd/packages/chrome-compile/artifacts.json), [v24 layer inputs](https://github.com/remotion-dev/remotion/blob/d9fb361ac555a96e66a68ebbf2829d045415e8cd/packages/lambda-binaries/binaries.json) and [previous regional versions](https://github.com/remotion-dev/remotion/blob/d9fb361ac555a96e66a68ebbf2829d045415e8cd/packages/lambda/src/shared/hosted-layers.ts) are preserved. All 11 previous download URLs returned the expected sizes.

To roll back, restore those references and the matching renderer, browser cache version, signing pins and checksum documentation from the previous revision. Rebuild the function ZIP and manifests. Redeploy the matching composition bundle and function, and repeat the representative render before switching callers back. Keep existing versioned files and layer ARNs available to applications pinned to either release.
