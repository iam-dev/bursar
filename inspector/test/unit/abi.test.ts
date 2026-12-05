import { toEventSelector } from "viem";
import { describe, expect, it } from "vitest";
import { rolesEventsAbi } from "../../src/abi.js";
import { L } from "../../src/literals.js";

describe("event ABI against literals.json", () => {
  it("has exactly one ABI event per literal, with the literal topic", () => {
    expect(rolesEventsAbi.length).toBe(Object.keys(L.events).length);
    for (const ev of rolesEventsAbi) {
      const lit = L.events[ev.name];
      expect(lit, ev.name).toBeDefined();
      expect(toEventSelector(ev), ev.name).toBe(lit!.topic.toLowerCase());
    }
  });
});
