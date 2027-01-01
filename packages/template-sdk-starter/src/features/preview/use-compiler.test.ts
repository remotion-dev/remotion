import { expect, test } from "bun:test";
import { sameSelection } from "./use-compiler";

test("selects the composition again when Preview removes a prop", () => {
  expect(
    sameSelection(
      { compositionId: "Layers", inputProps: {} },
      { compositionId: "Layers", inputProps: { title: undefined } },
    ),
  ).toBe(false);
  expect(
    sameSelection(
      { compositionId: "Layers", inputProps: { title: "Hello" } },
      { compositionId: "Layers", inputProps: { title: "Hello" } },
    ),
  ).toBe(true);
});
