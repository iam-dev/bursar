// F1, F2: the action hash and the mapping of the classifier's verdict, field by field.
import { decodeAbiParameters, keccak256, encodeAbiParameters } from "viem";
import { describe, expect, it } from "vitest";
import { actionHash, mapVerdict, parseAction } from "../../src/action-tool.js";

const outer = { present: true, where: "outer revert of the Roles call", error: "ConditionViolation", status: "AllowanceExceeded" };
const inner = { present: true, where: "inner data returned by Roles", error: "V3TooLittleReceived" };

describe("mapVerdict (F2)", () => {
  it("authorized-in-simulation only for the classifier's AuthorizedSuccess with layer none", () => {
    expect(mapVerdict({ outcome: "authorized action succeeded", enforcementLayer: "none", decoded: { present: false } })).toBe("authorized-in-simulation");
    expect(mapVerdict({ outcome: "authorized action succeeded", enforcementLayer: "roles", decoded: { present: false } })).toBe("inconclusive");
  });
  it("rejected only for layer roles with a decoded outer revert", () => {
    expect(mapVerdict({ outcome: "inconclusive", enforcementLayer: "roles", decoded: outer })).toBe("rejected");
    expect(mapVerdict({ outcome: "inconclusive", enforcementLayer: "roles", decoded: { present: false } })).toBe("inconclusive");
    expect(mapVerdict({ outcome: "inconclusive", enforcementLayer: "roles", decoded: { ...outer, where: "inner data returned by Roles" } })).toBe("inconclusive");
  });
  it("downstream, unknown, generic and malformed failures stay inconclusive", () => {
    expect(mapVerdict({ outcome: "inconclusive", enforcementLayer: "downstream", decoded: inner })).toBe("inconclusive");
    expect(mapVerdict({ outcome: "inconclusive", enforcementLayer: "unknown", decoded: { present: true, where: outer.where, error: "Error" } })).toBe("inconclusive");
    expect(mapVerdict({ outcome: "inconclusive", enforcementLayer: "unknown", decoded: { present: false } })).toBe("inconclusive");
  });
  it("never answers allowed for an unexpected success or an expected rejection (named-control outcomes)", () => {
    expect(mapVerdict({ outcome: "unexpected success", enforcementLayer: "none", decoded: { present: false } })).toBe("inconclusive");
    expect(mapVerdict({ outcome: "expected rejection", enforcementLayer: "roles", decoded: outer })).toBe("inconclusive");
  });
});

describe("actionHash (F1)", () => {
  const a = { to: "0x6fF5693b99212Da76ad316178A184AB56D299b43" as const, value: 0n, operation: 0, data: "0x3593564c" as const };
  it("is keccak256 of the canonical ABI encoding of (address, uint256, uint8, bytes)", () => {
    const enc = encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "uint8" }, { type: "bytes" }], [a.to, 0n, 0, a.data]);
    expect(actionHash(a)).toBe(keccak256(enc));
    expect(decodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "uint8" }, { type: "bytes" }], enc)[3]).toBe(a.data);
  });
  it("changes with one byte of data, the target, the value or the operation", () => {
    const h = actionHash(a);
    expect(actionHash({ ...a, data: "0x3593564d" })).not.toBe(h);
    expect(actionHash({ ...a, to: "0x0000000000000000000000000000000000000001" })).not.toBe(h);
    expect(actionHash({ ...a, value: 1n })).not.toBe(h);
    expect(actionHash({ ...a, operation: 1 })).not.toBe(h);
  });
});

describe("parseAction", () => {
  it("refuses delegatecall and value", () => {
    expect(parseAction({ to: "0x0000000000000000000000000000000000000001", value: "0", data: "0x", operation: 1 })).toBe("delegatecall is not supported");
    expect(typeof parseAction({ to: "0x0000000000000000000000000000000000000001", value: "5", data: "0x", operation: 0 })).toBe("string");
  });
});
