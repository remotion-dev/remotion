import { expect, test } from "bun:test";
import React, { act } from "react";
import { Internals } from "remotion";
import { mountTestComponent } from "../mount-test-component";
import { NumberField, TextField } from "./fields";
import { PropFieldEditor } from "./layer-inspector";

const mount = async (element: React.ReactElement) => {
  const container = await mountTestComponent(element);

  const input = (label: string) => {
    const element = container.querySelector<HTMLInputElement>(
      `input[aria-label="${label}"]`,
    );
    if (!element) throw new Error(`No input labelled ${label}`);
    return element;
  };

  const type = async (label: string, text: string) => {
    const element = input(label);
    await act(() => element.focus());
    await act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set?.call(element, text);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  const press = (label: string, key: string) =>
    act(() => {
      input(label).dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true }),
      );
    });

  const drag = (label: string, pixels: number) =>
    act(() => {
      const handle = input(label).parentElement?.querySelector(
        '[title="Drag to change"]',
      );
      if (!handle) throw new Error(`No drag handle for ${label}`);
      // happy-dom has no pointer capture.
      Object.assign(handle, {
        setPointerCapture: () => undefined,
        releasePointerCapture: () => undefined,
      });
      handle.dispatchEvent(
        new PointerEvent("pointerdown", {
          clientX: 100,
          pointerId: 1,
          bubbles: true,
        }),
      );
      handle.dispatchEvent(
        new PointerEvent("pointerup", {
          clientX: 100 + pixels,
          pointerId: 1,
          bubbles: true,
        }),
      );
    });

  return { input, type, press, drag };
};

test("Escape in a number or text field cancels the typed value", async () => {
  const commits: unknown[] = [];
  const view = await mount(
    <>
      <NumberField
        ariaLabel="X1"
        value={0.4}
        step={0.01}
        fallbackValue={null}
        onCommit={(value) => commits.push(value)}
        onCancel={null}
      />
      <TextField
        ariaLabel="Layer name"
        value="Box"
        onCommit={(value) => commits.push(value)}
      />
    </>,
  );

  await view.type("X1", "0.9");
  await view.press("X1", "Escape");
  await view.type("Layer name", "Changed");
  await view.press("Layer name", "Escape");
  await view.type("X1", "0.7");
  await view.press("X1", "Enter");

  expect(commits).toEqual([0.7]);
});

test("dragging or stepping an unset Opacity starts from its default of 1", async () => {
  const commits: unknown[] = [];
  const view = await mount(
    <PropFieldEditor
      fieldKey="style.opacity"
      field={Internals.transformSchema["style.opacity"]}
      codeValue={undefined}
      badge={null}
      keyframe={undefined}
      onCommit={(value) => commits.push(value)}
      onPreview={() => undefined}
      onCancelPreview={() => undefined}
    />,
  );

  await view.drag("Opacity", -10);
  await act(() => view.input("Opacity").focus());
  await view.press("Opacity", "ArrowDown");

  expect(commits).toEqual([0.9, 0.99]);
});

test("typed decimals are kept unless the field is an integer field", async () => {
  const commits: unknown[] = [];
  const view = await mount(
    <>
      <NumberField
        ariaLabel="Frames per second"
        value={30}
        min={1}
        max={240}
        fallbackValue={null}
        onCommit={(value) => commits.push(value)}
        onCancel={null}
      />
      <NumberField
        ariaLabel="Duration in frames"
        value={90}
        min={1}
        integer
        fallbackValue={null}
        onCommit={(value) => commits.push(value)}
        onCancel={null}
      />
    </>,
  );

  await view.type("Frames per second", "29.97");
  await view.press("Frames per second", "Enter");
  await view.type("Duration in frames", "60.6");
  await view.press("Duration in frames", "Enter");

  expect(commits).toEqual([29.97, 61]);
});
