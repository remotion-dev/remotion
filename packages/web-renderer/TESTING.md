# Web renderer test time

Aim for **under 10 minutes** from the start to the end of the `Web renderer tests` job on one hosted macOS runner. Include checkout, installation, builds, the Bun tests, Chrome, Firefox, WebKit and React 18. Track queue time and the changed-file flake check separately. Compare several runs when possible. Cache hits and GPU load affect the result.

The [December 18 baseline](https://github.com/remotion-dev/remotion/actions/runs/50327635925/job/155247840655) took 14m24s after [grouping native screenshots](https://github.com/remotion-dev/remotion/pull/14344). Each browser loaded 165 files. About 215 seconds elapsed outside the individual file timings, including 104 seconds in Firefox. This includes browser startup and module loading. Summing file times this way only works with one worker.

## Tradeoffs

- **Page reuse.** The full CI run uses Vitest's `--no-isolate`. Each worker reuses its document and imported modules across files. Browsers still run sequentially. A previous file can warm a cache or leave state behind. Restore timer stubs before switching back to real timers, dispose spies, unmount roots and give cold-load tests their own font registration. Use the same preferred stylesheet title (`a`) across SVG fixtures because the document remembers it after a stylesheet is removed.
- **Independent checks.** Regular local runs keep file isolation. On PRs changing one to five browser test files, the flake job also runs each of those files five times with file isolation. Larger changes should run the repetitions locally. A repeat within a file still shares that file's state. Use a shuffled full run to catch tests that pollute later files.
- **Focused renders.** One partial export checks progress, duration and cleanup together. The cancellation tests check disposal and telemetry without a second render on a fixed timer. This exercises fewer render lengths and timing combinations. Keep full frame sequences for regressions that depend on earlier frames.
- **Pixel coverage.** Snapshot grids and representative frames reduce the number of standalone scenes. Keep viewport-dependent, transparent and globally styled scenes separate. Chrome's test-only `NoIdleEncodingForWebTests` flag changes when PNGs are encoded. Measure production encoding latency separately. Native comparisons still check decoded RGBA, and failures retain the original images, diff and metadata. Successful mask and font checks no longer save extra diagnostic files.
- **ThreeCanvas.** The batch stills test preserves the WebGL drawing buffer and checks that both frames contain content. Otherwise WebKit can clear a frame before readback, and comparing a blank frame to a rendered one can pass. This test covers seeking with a preserved buffer. The 60 fps media test still uses the default buffer behavior.
- **Setup.** CI installs the test workspaces and their dependencies with the frozen lockfile. Design and Studio are selected directly to resolve their React 19 types alongside the React 18 suite. The flake job only needs the web renderer and root tools. Playwright installs Firefox and WebKit. Chrome uses the runner's installed `chrome` channel. Revisit these filters if a task starts using another workspace or browser.

## Reproduce

From the repository root with Bun dependencies and browsers installed, run the full suite with the worker limit used on a three-core Mac.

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
