// F1, F2: the action hash and the mapping of the classifier's verdict, field by field.
import { decodeAbiParameters, encodeAbiParameters, keccak256, toFunctionSelector } from "viem";
import { describe, expect, it } from "vitest";
import { actionHash, isAuthorizationRejection, mapVerdict, parseAction } from "../../src/action-tool.js";

const W = "outer revert of the Roles call";
const outer = { present: true, where: W, error: "ConditionViolation", selector: "0xd0a9bf58" as const, status: "AllowanceExceeded", args: ["17", "1"] };
const noMembership = { present: true, where: W, error: "NoMembership", selector: "0xfd8e9f28" as const, args: [] as string[] };
const sel = (sig: string) => toFunctionSelector(sig);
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

describe("authorization rejections only (PR #49 review F1)", () => {
  const roles = (decoded: object) => mapVerdict({ outcome: "inconclusive", enforcementLayer: "roles", decoded: decoded as never });
  it("rejected: ConditionViolation with a non-Ok status, NoMembership, NotAuthorized naming an address", () => {
    expect(roles(outer)).toBe("rejected");
    expect(roles({ ...outer, status: "ParameterNotAllowed" })).toBe("rejected");
    expect(roles(noMembership)).toBe("rejected");
    expect(roles({ present: true, where: W, error: "NotAuthorized", selector: sel("NotAuthorized(address)"), args: ["1234"] })).toBe("rejected");
  });
  it("inconclusive: Roles' other errors", () => {
    for (const e of ["ModuleTransactionFailed()", "CalldataOutOfBounds()", "FunctionSignatureTooShort()", "MalformedMultiEntrypoint()"]) {
      expect(roles({ present: true, where: W, error: e.replace("()", ""), selector: sel(e), args: [] }), e).toBe("inconclusive");
    }
  });
  it("inconclusive: invalid arguments, an Ok status, a name that does not match the selector, or a wrapped error", () => {
    expect(roles({ ...outer, status: "Ok" })).toBe("inconclusive");
    expect(roles({ ...outer, status: undefined })).toBe("inconclusive");
    expect(roles({ ...outer, args: ["17"] })).toBe("inconclusive");
    expect(roles({ ...noMembership, args: ["1"] })).toBe("inconclusive");
    expect(roles({ present: true, where: W, error: "NotAuthorized", selector: sel("NotAuthorized(address)"), args: [(1n << 160n).toString()] })).toBe("inconclusive");
    expect(roles({ present: true, where: W, error: "NotAuthorized", selector: sel("NotAuthorized(address)"), args: [] })).toBe("inconclusive");
    expect(roles({ ...noMembership, selector: sel("ModuleTransactionFailed()") })).toBe("inconclusive");
    expect(roles({ ...noMembership, wrappedInExecutionFailed: true })).toBe("inconclusive");
  });
  it("the recorded NoMembership and AllowanceExceeded rejections qualify", () => {
    expect(isAuthorizationRejection(noMembership)).toBe(true);
    expect(isAuthorizationRejection(outer)).toBe(true);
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
