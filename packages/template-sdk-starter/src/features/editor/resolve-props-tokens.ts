import { staticFile } from "remotion";
import { NoReactInternals } from "remotion/no-react";

export const resolvePropsTokens = (
  props: Record<string, unknown>,
): Record<string, unknown> =>
  JSON.parse(JSON.stringify(props), (_key, value: unknown) => {
    if (typeof value !== "string") {
      return value;
    }

    if (value.startsWith(NoReactInternals.DATE_TOKEN)) {
      return new Date(value.slice(NoReactInternals.DATE_TOKEN.length));
    }

    if (value.startsWith(NoReactInternals.FILE_TOKEN)) {
      const encoded = value.slice(NoReactInternals.FILE_TOKEN.length);
      try {
        return staticFile(decodeURIComponent(encoded));
      } catch {
        return value;
      }
    }

    return value;
  });

export const getPreviewInputProps = ({
  propsOverride,
  defaultProps,
}: {
  propsOverride: Record<string, unknown>;
  defaultProps: Record<string, unknown> | null;
}): Record<string, unknown> => ({
  ...Object.fromEntries(
    Object.keys(defaultProps ?? {}).map((key) => [key, undefined]),
  ),
  ...resolvePropsTokens(propsOverride),
});
