# Web renderer test time

Aim for **under 10 minutes** for the full browser suite on one hosted Mac. Measure from job start through cleanup, including checkout, installs, builds, Bun tests and React 18. Track queue time and the changed-file flake check separately. Compare several runs when possible. Cache hits and GPU load affect the result.

## Single-runner comparison

Each December 18 job ran Chrome, Firefox and WebKit in sequence on one three-core Mac. The first pair used Chrome 158 and 165 files per browser. The second used Chrome 159 and 166 files per browser after [reverting the matrix](https://github.com/remotion-dev/remotion/commit/9dafd8e1e77a1c4a7cb9f0ec5f8c81382f6668e2). Compare within each pair because the runner, browser and test suite can change between runs.

| Time on one Mac                        | [158 baseline][] | [158 optimized][] | [159 baseline][] | [159 optimized][] |
| -------------------------------------- | ---------------: | ----------------: | ---------------: | ----------------: |
| Chrome                                 |          307.0 s |           238.0 s |          213.2 s |           173.0 s |
| Firefox                                |          214.1 s |            81.5 s |          129.2 s |            68.2 s |
| WebKit                                 |          144.8 s |            74.5 s |           88.6 s |            56.0 s |
| Setup, builds, other tests and cleanup |          198.1 s |           142.0 s |          132.0 s |           113.8 s |
| **Whole job**                          |       **14m24s** |         **8m56s** |        **9m23s** |         **6m51s** |
| Queue before the job                   |            3m39s |            34m15s |           29m53s |            29m57s |
| Turbo cache hits                       |             9/36 |              0/36 |            34/36 |              0/36 |

Both baselines include [grouped screenshots](https://github.com/remotion-dev/remotion/pull/14344). The optimized runs combined page reuse, fewer repeated renders and a smaller install. A busy queue can outweigh these savings. The first optimized job ran 5m28s faster but waited over 30 minutes longer to start.

With one worker, subtract the sum of file durations from each Vitest duration to estimate time spent outside individual files, including browser startup and module loading. Across all three browsers this dropped from about 215 to 38 seconds in the first pair and from 123 to 26 seconds in the second. The calculation breaks down when workers overlap.

## Tradeoffs

- **One Mac.** Chrome, Firefox and WebKit run in sequence. This pays for setup, builds and Bun tests once and needs only one slot in the Mac queue. Two free Macs could finish sooner. In the [parallel trial](https://github.com/remotion-dev/remotion/actions/runs/50343955218), both jobs took about five minutes each but started nearly 12 minutes apart. The last job finished 16m59s after the first started.
- **Page reuse.** The full CI run uses Vitest's `--no-isolate`. Each worker reuses its document and imported modules across files. A previous file can warm a cache or leave state behind. Restore timer stubs before switching back to real timers, dispose spies, unmount roots and give cold-load tests their own font registration. Use the same preferred stylesheet title (`a`) across SVG fixtures because the document remembers it after a stylesheet is removed.
- **Independent checks.** Regular local runs keep file isolation. On PRs changing one to five browser test files, the flake job also runs each of those files five times with file isolation. Larger changes should run the repetitions locally. A repeat within a file still shares that file's state. Use a shuffled full run to catch tests that pollute later files.
- **Focused renders.** One partial export checks progress, duration and cleanup together. The cancellation tests check disposal and telemetry without a second render on a fixed timer. This exercises fewer render lengths and timing combinations. Keep full frame sequences for regressions that depend on earlier frames.
- **Snapshot grids.** The border-radius tests render ten scenes independently and compare two grids per browser. They allow zero pixels above the color threshold so a small failing case cannot disappear into a larger image. The transform tests render 18 fixtures in three sheets using the default screenshot tolerance. Use the fixture order to identify a failing cell. Compare every cell with a standalone render when regrouping. Keep scenes with different viewport or background requirements separate.
- **Native grids.** Self-contained object-position and raster scenes can share a screenshot. The first mismatch reports the fixture and frame. Grids move scenes on the page, which can change text rounding, blending or clipping. Check the result against each original capture before grouping. A full-size PNG can contain blank rows outside the viewport. `captureNativeReference()` expands a small viewport before mounting the fixture and restores it after the test. Leave space for the largest glyphs, shadows and transforms when reducing cell size.
- **Pixel coverage.** Chrome's test-only `NoIdleEncodingForWebTests` flag changes when PNGs are encoded. Measure production encoding latency separately. Native comparisons check decoded RGBA, including color behind zero alpha. Matching images have no diff to inspect. Mismatches retain both original PNGs, a diff, the first differing pixel and runtime metadata.
- **Launcher tests.** Argument handling uses an in-memory command recorder. This avoids a separate Bun process per assertion. The full job still exercises the real launcher and browser processes. Check the CLI directly when changing how it launches a process or propagates its exit status.
- **Setup.** CI installs the test workspaces and their dependencies with the frozen lockfile. Design and Studio are selected directly to resolve their React 19 types alongside the React 18 suite. The flake job only needs the web renderer and root tools. Chrome uses the runner's installed `chrome` channel. Only jobs that need Firefox and WebKit download them. Revisit these filters if a task starts using another workspace or browser.

## Reproduce

From the repository root with Bun dependencies and browsers installed, run all three browsers with the worker limit used on a three-core Mac.

```sh
bun run testwebrenderer --log-order=stream -- --no-isolate --maxWorkers=1
```

To investigate a failure, rerun the affected browser in a reproducible file order, then check the failing file in isolation.

```sh
cd packages/web-renderer
bunx vitest src/test --browser --run --project firefox --no-isolate --maxWorkers=1 --sequence.shuffle.files --sequence.seed=14269
bunx vitest src/test/native-large-font-reference-readiness.test.tsx --browser --run --project firefox --isolate --repeats 4
```

Read the slowest-file report in CI before adding more frames. The first attempt of a test counts toward the limits of 40 native captures per file, 300 captures per browser and 50 million native reference pixels per browser. These limits catch repeated screenshot work even when a fast runner hides the cost.

[158 baseline]: https://github.com/remotion-dev/remotion/actions/runs/50327635925/job/155247840655
[158 optimized]: https://github.com/remotion-dev/remotion/actions/runs/50334130156/job/155270887004
[159 baseline]: https://github.com/remotion-dev/remotion/actions/runs/50363517938/job/155375296002
[159 optimized]: https://github.com/remotion-dev/remotion/actions/runs/50366164020/job/155381107410
