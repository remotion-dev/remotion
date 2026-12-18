# Web renderer test time

Aim for **under 10 minutes** for the full browser suite on hosted macOS. Measure from job start through cleanup, including checkout, installs, builds, Bun tests and React 18. With [two parallel jobs](https://github.com/remotion-dev/remotion/pull/14269), record the longer job for latency and add both durations for runner usage. Track queue time and the changed-file flake check separately. Compare several runs when possible. Cache hits and GPU load affect the result.

## Single-runner comparison

Both December 18 runs used one three-core Mac, Chrome 158 and 165 files per browser. Both ran all three engines in sequence and took 420 native screenshots. The [baseline](https://github.com/remotion-dev/remotion/actions/runs/50327635925/job/155247840655) already included [grouped screenshots](https://github.com/remotion-dev/remotion/pull/14344). The [faster run](https://github.com/remotion-dev/remotion/actions/runs/50334130156/job/155270887004) combined page reuse, fewer repeated renders and a smaller install. It had no Turbo cache hits.

| Time on one Mac                        |   Baseline | Faster run |
| -------------------------------------- | ---------: | ---------: |
| Chrome                                 |    307.0 s |    238.0 s |
| Firefox                                |    214.1 s |     81.5 s |
| WebKit                                 |    144.8 s |     74.5 s |
| Setup, builds, other tests and cleanup |    198.1 s |    142.0 s |
| **Whole job**                          | **14m24s** |  **8m56s** |

About 215 seconds of browser time fell outside the individual file timings in the baseline, compared with 38 seconds on the faster run. This includes browser startup and module loading. With one worker, subtract the sum of file durations from each Vitest duration to estimate this overhead. The calculation breaks down when workers overlap.

## Tradeoffs

- **Parallel jobs.** Chrome runs on one Mac. Firefox and WebKit run in sequence on a second Mac. Both jobs must pass. With two free runners this shortens the wait, but repeats checkout, install, build and Bun tests. A busy queue can delay one half. Run all three on one Mac periodically to separate improvements in the suite from extra capacity.
- **Page reuse.** The full CI run uses Vitest's `--no-isolate`. Each worker reuses its document and imported modules across files. A previous file can warm a cache or leave state behind. Restore timer stubs before switching back to real timers, dispose spies, unmount roots and give cold-load tests their own font registration. Use the same preferred stylesheet title (`a`) across SVG fixtures because the document remembers it after a stylesheet is removed.
- **Independent checks.** Regular local runs keep file isolation. On PRs changing one to five browser test files, the flake job also runs each of those files five times with file isolation. Larger changes should run the repetitions locally. A repeat within a file still shares that file's state. Use a shuffled full run to catch tests that pollute later files.
- **Focused renders.** One partial export checks progress, duration and cleanup together. The cancellation tests check disposal and telemetry without a second render on a fixed timer. This exercises fewer render lengths and timing combinations. Keep full frame sequences for regressions that depend on earlier frames.
- **Pixel coverage.** Snapshot grids and representative frames reduce the number of standalone scenes. Keep viewport-dependent, transparent and globally styled scenes separate. Chrome's test-only `NoIdleEncodingForWebTests` flag changes when PNGs are encoded. Measure production encoding latency separately. Native comparisons still check decoded RGBA, and failures retain the original images, diff and metadata. Successful mask and font checks no longer save extra diagnostic files.
- **Setup.** CI installs the test workspaces and their dependencies with the frozen lockfile. Design and Studio are selected directly to resolve their React 19 types alongside the React 18 suite. The flake job only needs the web renderer and root tools. Chrome uses the runner's installed `chrome` channel. Only jobs that need Firefox and WebKit download them. Revisit these filters if a task starts using another workspace or browser.

## Reproduce

From the repository root with Bun dependencies and browsers installed, reproduce the two jobs with the worker limit used on a three-core Mac.

```sh
bun run testwebrenderer --log-order=stream -- --no-isolate --maxWorkers=1 --project chromium
bun run testwebrenderer --log-order=stream -- --no-isolate --maxWorkers=1 --project firefox --project webkit
```

For a single-runner comparison, omit the project filters.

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
