---
name: web-renderer-test
description: Add explicitly requested web renderer tests or update existing ones for implementation changes.
---

Use this skill to update existing web renderer tests when needed for implementation changes. Add new tests only when the user explicitly requests them.

The web renderer is in `packages/web-renderer` and the test suite is in `packages/web-renderer/src/test`.

Run a test file from `packages/web-renderer` in Chromium, Firefox and WebKit.

```sh
bunx vitest src/test/solid-opacity.test.tsx --browser --run
```

## Check the exported result

Use the same expected CSS behavior in all three browsers. Keep workarounds for demonstrated differences in APIs, computed styles or layout. Avoid branching on the user agent to reproduce a browser's rounding, dithering or antialiasing.

- Prefer assertions on the exported canvas. Check which layer is visible at an overlap, where clipping starts and ends, or whether a gradient repeats to the far edge. Sample inside color bands and on both sides of a boundary.
- Derive expected colors from fixture inputs. For opaque pixels, keep alpha exact. Where blending or dithering rounds RGB values differently, allow a small per-channel difference in that assertion, typically at most 2 out of 255. Keep exact checks where appropriate. Avoid a global mismatch allowance that could hide a missing line or a small failing grid cell.
- For complex scenes that need a visual reference, use `testImage` or `testCompositions` from `utils.ts`. Review differences before accepting snapshots. Migrating an exact native comparison does not require adding PNGs.
- Verify that the assertion catches the original regression. Run the affected tests in all three browsers and explain any capability-specific exclusions.

## Keep the suite small

The [full CI run](../../../packages/web-renderer/TESTING.md) shares a document and imported modules across files in each browser worker. Restore mocks, timers and DOM state, and give cold-load cases independent caches. The changed-file flake check keeps file isolation.

Prefer extending an existing fixture grid. Use a representative frame and scale instead of multiplying every case across frames, scales, opacity variants, and literal controls. Keep parser and state assertions cheap and retain extra fixtures in Studio for manual investigation.

Do not add native screenshot comparisons, warm-up captures, fallback renders, or success-path PNG evidence unless the user specifically requests that methodology.

When retaining an existing exact browser comparison, use `expectNativePixels({cases, columns})` from `expect-native-pixels.tsx` for self-contained scenes. The grid uses a white background, fixed cell sizes and frozen frames. Keep cases that depend on the viewport, global selectors, transparency or canvas siblings separate. Check that each grouped cell still matches its standalone reference.

CI reports the five slowest files and counts calls to `captureNativeReference()` on the first attempt of each test. The limits are 40 captures per file and 300 captures and 50 million reference pixels per browser. If a change exceeds a limit, consolidate related cases and keep the frames that reproduce the bug.

## Example

In the [opacity group fixture](../../../packages/web-renderer/src/test/fixtures/solid-opacity.tsx), a red rectangle overlaps a blue rectangle inside a group with 40% opacity on white. The red area should have the same color inside and outside the overlap. Applying opacity to each child separately would let blue show through.

```tsx
import {test} from 'vitest';
import '../symbol-dispose';
import {opacityGroup} from './fixtures/solid-opacity';
import {renderOpaquePixels} from './utils';

test('applies opacity once to overlapping children', async () => {
  const {check} = await renderOpaquePixels(opacityGroup, 0, 2);
  check(104, 44, [255, 153, 153]); // Overlap
  check(140, 80, [255, 153, 153]); // Red only
});
```

The last argument to `renderOpaquePixels` is the maximum RGB difference per channel. Use `0` for exact colors. The helper checks that alpha is 255. For transparent output, read the exported canvas with `getImageData()` and check alpha explicitly.

## Adding a new test

1. Add a new fixture in `packages/web-renderer/src/test/fixtures`.
2. Register the fixture in `packages/web-renderer/src/test/Root.tsx` for preview in Studio.
3. Add a new test in `packages/web-renderer/src/test`.
4. Run the affected file with `bunx vitest` as shown above.
5. If the change adds support for a property, update `packages/docs/docs/client-side-rendering/limitations.mdx`.
