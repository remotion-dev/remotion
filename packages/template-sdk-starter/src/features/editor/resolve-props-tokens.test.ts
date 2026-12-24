import { expect, test } from "bun:test";
import {
  getPreviewInputProps,
  resolvePropsTokens,
} from "./resolve-props-tokens";

test("Preview leaves out defaultProps that the override removes, like Save", () => {
  expect(
    getPreviewInputProps({
      propsOverride: { color: "red", image: "remotion-file:logo.png" },
      defaultProps: { title: "Hello", color: "blue" },
    }),
  ).toStrictEqual({ title: undefined, color: "red", image: "/logo.png" });
});

test("turns file and date tokens into values for the composition", () => {
  expect(
    resolvePropsTokens({
      image: "remotion-file:my%20logo.png",
      date: "remotion-date:2024-01-01T00:00:00.000Z",
      nested: [{ image: "remotion-file:logo.png" }],
    }),
  ).toEqual({
    image: "/my%20logo.png",
    date: new Date("2024-01-01T00:00:00.000Z"),
    nested: [{ image: "/logo.png" }],
  });
});

test("keeps file tokens that staticFile() rejects", () => {
  expect(
    resolvePropsTokens({
      prefixed: "remotion-file:public/logo.png",
      remote: "remotion-file:https://example.com/a.png",
    }),
  ).toEqual({
    prefixed: "remotion-file:public/logo.png",
    remote: "remotion-file:https://example.com/a.png",
  });
});
