import { expect, test } from "bun:test";
import { setCompositionDefaultProps } from "@remotion/codemods";
import { getRegistrations } from "./compositions";

const getRoot = (
  defaultProps: string,
) => `import {Composition, staticFile} from "remotion";
const name = "title";
const Main = () => null;
export const Root = () => (
  <Composition id="Comp" component={Main} durationInFrames={90} fps={30} width={1280} height={720} defaultProps={${defaultProps}} />
);
`;

test("reads defaultProps with staticFile() and Date values and saves them back", () => {
  const project = {
    rootDir: "/",
    files: {
      "/src/Root.tsx": getRoot(
        `{title: "Hello", image: staticFile("logo.png"), date: new Date("2024-01-01")}`,
      ),
    },
  };

  const [composition] = getRegistrations(project, "/src/Root.tsx").compositions;
  expect(composition.defaultProps).toEqual({
    title: "Hello",
    image: "remotion-file:logo.png",
    date: "remotion-date:2024-01-01",
  });

  const result = setCompositionDefaultProps({
    project,
    compositionFile: "/src/Root.tsx",
    compositionId: "Comp",
    defaultProps: {
      ...(composition.defaultProps as Record<string, string>),
      title: "Changed",
    },
  });
  expect(result.changes[0].nextContents).toContain(
    `defaultProps={{
    title: "Changed",
    image: staticFile("logo.png"),
    date: new Date("2024-01-01"),
  }}`,
  );
});

test("does not read defaultProps that use a computed key", () => {
  const [computed] = getRegistrations(
    { rootDir: "/", files: { "/src/Root.tsx": getRoot(`{[name]: "Hello"}`) } },
    "/src/Root.tsx",
  ).compositions;
  expect(computed.defaultProps).toBe(null);

  const [literal] = getRegistrations(
    {
      rootDir: "/",
      files: { "/src/Root.tsx": getRoot(`{["title"]: "Hello"}`) },
    },
    "/src/Root.tsx",
  ).compositions;
  expect(literal.defaultProps).toEqual({ title: "Hello" });
});
