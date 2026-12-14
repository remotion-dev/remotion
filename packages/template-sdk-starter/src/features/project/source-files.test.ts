import { expect, test } from "bun:test";
import {
  applySourceFileChanges,
  diffSourceFiles,
  reconcileSourceChanges,
  recordSourceWrites,
  type IncomingSourceFileChange,
  type SourceFiles,
  type SourceWriteLedger,
} from "./source-files";

const path = "src/Launch.tsx";

const write = (
  state: { files: SourceFiles; ledger: SourceWriteLedger },
  revision: number,
  contents: string | null,
) => ({
  files: applySourceFileChanges(state.files, [{ path, contents }]),
  ledger: recordSourceWrites(state.ledger, [{ path, contents, revision }]),
});

const receive = (
  state: { files: SourceFiles; ledger: SourceWriteLedger },
  incoming: IncomingSourceFileChange[],
) => {
  const { outside, ledger } = reconcileSourceChanges({
    ledger: state.ledger,
    current: state.files,
    incoming,
  });
  return {
    files: applySourceFileChanges(state.files, outside),
    ledger,
    outside,
  };
};

const initial = { files: { [path]: "original" }, ledger: {} };

test("diff and apply are inverse, including added and deleted files", () => {
  const prev = { a: "1", b: "2", c: "3" };
  const next = { a: "1", b: "changed", d: "added" };
  const edits = diffSourceFiles(prev, next);
  expect(edits).toEqual([
    { path: "b", contents: "changed" },
    { path: "d", contents: "added" },
    { path: "c", contents: null },
  ]);
  expect(applySourceFileChanges(prev, edits)).toEqual(next);
  expect(diffSourceFiles(next, next)).toEqual([]);
});

test("applying changes without effect keeps the files object", () => {
  const files = { a: "1" };
  expect(
    applySourceFileChanges(files, [
      { path: "a", contents: "1" },
      { path: "missing", contents: null },
    ]),
  ).toBe(files);
});

test("paths named like Object.prototype members are ordinary files", () => {
  expect(diffSourceFiles({}, { constructor: "x" })).toEqual([
    { path: "constructor", contents: "x" },
  ]);
  expect(
    recordSourceWrites({}, [{ path: "toString", contents: "x", revision: 1 }]),
  ).toEqual({
    toString: {
      acked: 0,
      replaced: 0,
      pending: [{ revision: 1, contents: "x" }],
    },
  });
  expect(
    reconcileSourceChanges({
      ledger: {},
      current: {},
      incoming: [{ path: "constructor", contents: null, revision: null }],
    }).outside,
  ).toEqual([]);
});

test("an untagged echo of edit 1 arriving after edit 2 does not revert edit 2", () => {
  let state = write(write(initial, 1, "edit 1"), 2, "edit 2");

  const first = receive(state, [{ path, contents: "edit 1", revision: null }]);
  expect(first.outside).toEqual([]);
  expect(first.files[path]).toBe("edit 2");
  expect(first.ledger[path]).toEqual({
    acked: 1,
    replaced: 0,
    pending: [{ revision: 2, contents: "edit 2" }],
  });

  state = first;
  const second = receive(state, [{ path, contents: "edit 2", revision: null }]);
  expect(second.outside).toEqual([]);
  expect(second.files[path]).toBe("edit 2");
  expect(second.ledger[path]).toEqual({ acked: 2, replaced: 0, pending: [] });
});

test("untagged echo 2 arriving before echo 1 leaves the files at edit 2", () => {
  const state = write(write(initial, 1, "edit 1"), 2, "edit 2");

  const afterEcho2 = receive(state, [
    { path, contents: "edit 2", revision: null },
  ]);
  expect(afterEcho2.outside).toEqual([]);
  expect(afterEcho2.ledger[path]).toEqual({
    acked: 2,
    replaced: 0,
    pending: [{ revision: 1, contents: "edit 1" }],
  });

  const afterEcho1 = receive(afterEcho2, [
    { path, contents: "edit 1", revision: null },
  ]);
  expect(afterEcho1.outside).toEqual([]);
  expect(afterEcho1.files[path]).toBe("edit 2");
  expect(afterEcho1.ledger[path]).toEqual({
    acked: 2,
    replaced: 0,
    pending: [],
  });

  const outside = receive(afterEcho1, [
    { path, contents: "edit 1", revision: null },
  ]);
  expect(outside.outside).toEqual([{ path, contents: "edit 1" }]);
});

test("untagged echoes of three writes in reverse order are all recognized", () => {
  let state = write(write(write(initial, 1, "A"), 2, "B"), 3, "C");
  for (const contents of ["C", "B", "A"]) {
    const next = receive(state, [{ path, contents, revision: null }]);
    expect(next.outside).toEqual([]);
    expect(next.files[path]).toBe("C");
    state = next;
  }

  expect(state.ledger[path]).toEqual({ acked: 3, replaced: 0, pending: [] });
});

test("a write that an untagged store never echoed is settled by an outside edit", () => {
  const state = receive(write(write(initial, 1, "edit 1"), 2, "edit 2"), [
    { path, contents: "edit 2", revision: null },
  ]);
  const next = receive(state, [
    { path, contents: "agent edit", revision: null },
  ]);
  expect(next.outside).toEqual([{ path, contents: "agent edit" }]);
  expect(next.ledger[path]).toEqual({ acked: 2, replaced: 1, pending: [] });
});

test("a tagged echo settles the older writes that an untagged echo left pending", () => {
  const state = receive(write(write(write(initial, 1, "A"), 2, "B"), 3, "C"), [
    { path, contents: "B", revision: null },
  ]);
  expect(state.ledger[path].pending.map((entry) => entry.revision)).toEqual([
    1, 3,
  ]);
  const next = receive(state, [{ path, contents: "C", revision: 3 }]);
  expect(next.outside).toEqual([]);
  expect(next.ledger[path]).toEqual({ acked: 3, replaced: 0, pending: [] });
});

test("tagged echo 2 arriving before echo 1 leaves the files at edit 2", () => {
  const state = write(write(initial, 1, "edit 1"), 2, "edit 2");

  const afterEcho2 = receive(state, [
    { path, contents: "edit 2", revision: 2 },
  ]);
  expect(afterEcho2.outside).toEqual([]);
  expect(afterEcho2.ledger[path]).toEqual({
    acked: 2,
    replaced: 0,
    pending: [],
  });

  const afterEcho1 = receive(afterEcho2, [
    { path, contents: "edit 1", revision: 1 },
  ]);
  expect(afterEcho1.outside).toEqual([]);
  expect(afterEcho1.files[path]).toBe("edit 2");
  expect(afterEcho1.ledger[path]).toEqual({
    acked: 2,
    replaced: 0,
    pending: [],
  });
});

test("A to B to A: each untagged echo consumes only the oldest matching write", () => {
  let state = write(write(write(initial, 1, "A"), 2, "B"), 3, "A");

  for (const [contents, pending] of [
    ["A", [2, 3]],
    ["B", [3]],
    ["A", []],
  ] as const) {
    const next = receive(state, [{ path, contents, revision: null }]);
    expect(next.outside).toEqual([]);
    expect(next.files[path]).toBe("A");
    expect(next.ledger[path].pending.map((entry) => entry.revision)).toEqual([
      ...pending,
    ]);
    state = next;
  }

  expect(state.ledger[path].acked).toBe(3);
});

test("A to B to A with tagged echoes in reverse order", () => {
  let state = write(write(write(initial, 1, "A"), 2, "B"), 3, "A");
  for (const [contents, revision] of [
    ["A", 3],
    ["B", 2],
    ["A", 1],
  ] as const) {
    const next = receive(state, [{ path, contents, revision }]);
    expect(next.outside).toEqual([]);
    expect(next.files[path]).toBe("A");
    state = next;
  }

  expect(state.ledger[path]).toEqual({ acked: 3, replaced: 0, pending: [] });
});

test("an outside edit while a write is pending is accepted and clears the pending writes", () => {
  const state = write(initial, 1, "edit 1");

  for (const revision of [null, 7]) {
    const next = receive(state, [{ path, contents: "agent edit", revision }]);
    expect(next.outside).toEqual([{ path, contents: "agent edit" }]);
    expect(next.files[path]).toBe("agent edit");
    expect(next.ledger[path]).toEqual({ acked: 0, replaced: 1, pending: [] });
  }
});

test("after an outside edit, a late tagged echo of an older write does not revert the newer one", () => {
  let state = receive(write(write(initial, 2, "edit 1"), 3, "edit 2"), [
    { path, contents: "agent edit", revision: null },
  ]);
  expect(state.files[path]).toBe("agent edit");
  expect(state.ledger[path]).toEqual({ acked: 0, replaced: 3, pending: [] });

  state = receive(state, [{ path, contents: "edit 2", revision: 3 }]);
  expect(state.outside).toEqual([{ path, contents: "edit 2" }]);
  expect(state.ledger[path]).toEqual({ acked: 3, replaced: 3, pending: [] });

  state = receive(state, [{ path, contents: "edit 1", revision: 2 }]);
  expect(state.outside).toEqual([]);
  expect(state.files[path]).toBe("edit 2");
});

test("after an outside edit, tagged echoes in order end at the newest write", () => {
  let state = receive(write(write(initial, 1, "edit 1"), 2, "edit 2"), [
    { path, contents: "agent edit", revision: null },
  ]);
  for (const [contents, revision] of [
    ["edit 1", 1],
    ["edit 2", 2],
  ] as const) {
    state = receive(state, [{ path, contents, revision }]);
    expect(state.files[path]).toBe(contents);
  }

  expect(state.ledger[path]).toEqual({ acked: 2, replaced: 2, pending: [] });
});

test("the echo of a write that an outside edit replaced does not revert a newer pending write", () => {
  const state = write(
    receive(write(initial, 1, "edit 1"), [
      { path, contents: "agent edit", revision: null },
    ]),
    2,
    "edit 2",
  );

  const afterEcho1 = receive(state, [
    { path, contents: "edit 1", revision: 1 },
  ]);
  expect(afterEcho1.outside).toEqual([]);
  expect(afterEcho1.files[path]).toBe("edit 2");
  expect(afterEcho1.ledger[path]).toEqual({
    acked: 1,
    replaced: 1,
    pending: [{ revision: 2, contents: "edit 2" }],
  });

  const afterEcho2 = receive(afterEcho1, [
    { path, contents: "edit 2", revision: 2 },
  ]);
  expect(afterEcho2.outside).toEqual([]);
  expect(afterEcho2.ledger[path]).toEqual({
    acked: 2,
    replaced: 1,
    pending: [],
  });
});

test("with nothing pending, a change is outside only if the contents differ", () => {
  expect(
    receive(initial, [{ path, contents: "original", revision: null }]).outside,
  ).toEqual([]);
  expect(
    receive(initial, [{ path, contents: "agent edit", revision: null }])
      .outside,
  ).toEqual([{ path, contents: "agent edit" }]);
  expect(
    receive(initial, [{ path: "src/New.tsx", contents: "new", revision: null }])
      .files,
  ).toEqual({ [path]: "original", "src/New.tsx": "new" });
});

test("the echo of a delete is recognized, tagged and untagged", () => {
  const state = write(write(initial, 1, "edit 1"), 2, null);
  expect(state.files).toEqual({});

  const untagged = receive(
    receive(state, [{ path, contents: "edit 1", revision: null }]),
    [{ path, contents: null, revision: null }],
  );
  expect(untagged.outside).toEqual([]);
  expect(untagged.files).toEqual({});
  expect(untagged.ledger[path]).toEqual({ acked: 2, replaced: 0, pending: [] });

  const tagged = receive(
    receive(state, [{ path, contents: null, revision: 2 }]),
    [{ path, contents: "edit 1", revision: 1 }],
  );
  expect(tagged.outside).toEqual([]);
  expect(tagged.files).toEqual({});
});

test("outside deletes and outside re-creation after an own delete are accepted", () => {
  expect(receive(initial, [{ path, contents: null, revision: null }])).toEqual({
    files: {},
    ledger: {},
    outside: [{ path, contents: null }],
  });

  const deleted = write(initial, 1, null);
  const recreated = receive(deleted, [
    { path, contents: "agent file", revision: null },
  ]);
  expect(recreated.outside).toEqual([{ path, contents: "agent file" }]);
  expect(recreated.ledger[path]).toEqual({
    acked: 0,
    replaced: 1,
    pending: [],
  });
});

test("one batch can hold an echo and an outside edit for different paths", () => {
  const state = write(initial, 1, "edit 1");
  const next = receive(state, [
    { path, contents: "edit 1", revision: null },
    { path: "src/Other.tsx", contents: "agent file", revision: null },
  ]);
  expect(next.outside).toEqual([
    { path: "src/Other.tsx", contents: "agent file" },
  ]);
  expect(next.files).toEqual({
    [path]: "edit 1",
    "src/Other.tsx": "agent file",
  });
});
