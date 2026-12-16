import { expect, test } from "bun:test";

import { parseGraphState, serializeGraphState } from "../src/graph-state.ts";

test("round-trips graph focus and filters", () => {
  const state = {
    focus: "person:王安石",
    theme: "制度演化",
    types: new Set(["episode", "person"] as const),
    from: 1060,
    to: 1080,
  };

  expect(parseGraphState(serializeGraphState(state))).toEqual(state);
});

test("drops invalid years and unsupported node types", () => {
  const state = parseGraphState("?types=person,unknown&from=abc&to=1080");

  expect([...state.types]).toEqual(["person"]);
  expect(state.from).toBeUndefined();
  expect(state.to).toBe(1080);
});

test("serializes stable sorted types and omits empty values", () => {
  expect(
    serializeGraphState({
      focus: "",
      theme: "",
      types: new Set(["person", "episode"]),
      from: undefined,
      to: 1110,
    }),
  ).toBe("?types=episode%2Cperson&to=1110");
});
