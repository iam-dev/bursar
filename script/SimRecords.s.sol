// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {IRoles} from "../src/interfaces/IRoles.sol";
import {IERC20} from "../src/interfaces/IPermit2.sol";
import {ExperimentalWethUsdcPreset as P} from "../src/presets/ExperimentalWethUsdcPreset.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";
import {
    Classifier,
    Outcome,
    Layer,
    ExpectKind,
    Expectation,
    CallDesc,
    Baseline,
    Field,
    RawResult,
    Verdict
} from "../src/sim/Classifier.sol";

/// #5.5 / #5.6 Two steps used by script/simulate.sh. Neither broadcasts anything.
///
/// build():    reads the local fork (through the launcher's loopback URL) and writes the controls'
///             calldata to <dir>/calls.json.
/// classify(): offline. Reads <dir>/calls.json, <dir>/context.json and the normalised JSON-RPC
///             responses in <dir>/responses/, runs the Classifier and writes the evidence records.
contract SimRecords is Script {
    uint256 internal constant AMOUNT_IN = 0.01 ether;
    uint256 internal constant MIN_OUT = 10e6;
    uint256 internal constant FLOOR_X36 = 1_000e24;

    string internal dir;
    address internal safe;
    address internal roles;
    address internal agent;
    bytes32 internal roleKey;
    uint256 internal deadline;

    function _loadFixture() internal {
        dir = vm.envOr("BURSAR_SIM_DIR", string("sim-out"));
        string memory f = vm.readFile(string.concat(dir, "/fixture.json"));
        safe = vm.parseJsonAddress(f, ".safe");
        roles = vm.parseJsonAddress(f, ".roles");
        agent = vm.parseJsonAddress(f, ".agent");
        roleKey = vm.parseJsonBytes32(f, ".roleKey");
    }

    // ---------------------------------------------------------------- build

    function build() external {
        _loadFixture();
        deadline = block.timestamp + 1 hours;

        // What the positive control yields at this block, to place the per-hop floor and the
        // minimum output just above what is achievable. Simulated here; nothing is sent.
        bytes memory swapData = _swap(safe, MIN_OUT, FLOOR_X36);
        uint256 before = IERC20(A.USDC).balanceOf(safe);
        vm.prank(agent);
        (bool ok,) =
            IRoles(roles).execTransactionWithRoleReturnData(A.UNIVERSAL_ROUTER_2_1_2, 0, swapData, 0, roleKey, false);
        uint256 usdcOut = IERC20(A.USDC).balanceOf(safe) - before;
        require(ok && usdcOut > 0, "positive control did not execute in the build step");
        uint256 achievable = usdcOut * 1e36 / AMOUNT_IN;

        string memory out = "[";
        out = string.concat(
            out,
            _call(
                "positive",
                "",
                "fixture",
                ExpectKind.AuthorizedSuccess,
                bytes4(0),
                0,
                "AuthorizedSuccess",
                Field.None,
                swapData
            ),
            ","
        );
        out = string.concat(
            out,
            _call(
                "recipient-agent",
                "positive",
                "fixture",
                ExpectKind.RolesRejection,
                K.CONDITION_VIOLATION,
                7,
                "RolesRejection(ConditionViolation: ParameterNotAllowed)",
                Field.Recipient,
                _swap(agent, MIN_OUT, FLOOR_X36)
            ),
            ","
        );
        out = string.concat(
            out,
            _call(
                "per-hop-floor",
                "positive",
                "fixture",
                ExpectKind.DownstreamRejection,
                K.V3_TOO_LITTLE_RECEIVED_PER_HOP,
                0,
                "DownstreamRejection(V3TooLittleReceivedPerHop)",
                Field.HopFloor,
                _swap(safe, MIN_OUT, achievable + 1)
            ),
            ","
        );
        out = string.concat(
            out,
            _call(
                "minimum-output",
                "positive",
                "fixture",
                ExpectKind.DownstreamRejection,
                K.V3_TOO_LITTLE_RECEIVED,
                0,
                "DownstreamRejection(V3TooLittleReceived)",
                Field.AmountOutMin,
                _swap(safe, usdcOut + 1, FLOOR_X36)
            ),
            ","
        );
        // Separate scenario: same calldata as the positive control, different state.
        out = string.concat(
            out,
            _call(
                "unrelated-failure",
                "",
                "safe-without-weth (state override on the Safe's WETH balance)",
                ExpectKind.AuthorizedSuccess,
                bytes4(0),
                0,
                "AuthorizedSuccess",
                Field.None,
                swapData
            ),
            "]"
        );
        vm.writeFile(string.concat(dir, "/calls.json"), out);
    }

    function _swap(address recipient, uint256 minOut, uint256 hopFloor) internal view returns (bytes memory) {
        uint256[] memory minHopPriceX36 = new uint256[](1);
        minHopPriceX36[0] = hopFloor;
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(recipient, AMOUNT_IN, minOut, P.path(), true, minHopPriceX36);
        return abi.encodeWithSelector(P.EXECUTE_SELECTOR, hex"00", inputs, deadline);
    }

    function _call(
        string memory id,
        string memory baselineId,
        string memory scenario,
        ExpectKind kind,
        bytes4 selector,
        uint8 status,
        string memory expected,
        Field field,
        bytes memory data
    ) internal returns (string memory) {
        string memory o = string.concat("call-", id);
        vm.serializeString(o, "controlId", id);
        vm.serializeString(o, "baselineId", baselineId);
        vm.serializeString(o, "scenario", scenario);
        vm.serializeUint(o, "expectedKind", uint8(kind));
        vm.serializeBytes(o, "expectedSelector", abi.encodePacked(selector));
        vm.serializeUint(o, "expectedStatus", status);
        vm.serializeString(o, "expected", expected);
        vm.serializeUint(o, "field", uint8(field));
        vm.serializeAddress(o, "target", A.UNIVERSAL_ROUTER_2_1_2);
        vm.serializeBytes(o, "calldata", data);
        return vm.serializeBytes(
            o,
            "rolesCalldata",
            abi.encodeCall(
                IRoles.execTransactionWithRoleReturnData, (A.UNIVERSAL_ROUTER_2_1_2, 0, data, 0, roleKey, false)
            )
        );
    }

    // ------------------------------------------------------------- classify

    struct Ctx {
        string source;
        uint256 chainId;
        uint256 forkBlock;
        uint256 simulationBlock;
        bytes32 blockHash;
    }

    Ctx internal ctx;
    /// The chain ID the responding node reported for the current record; 0 = none was observed.
    /// ctx.chainId is the chain the simulation was meant to run on.
    uint256 internal observedChainId;
    string internal calls;
    Baseline internal positive; // set by the first fixture control classified as a positive control
    string internal positiveId;

    function classify() external {
        _loadFixture();
        string memory c = vm.readFile(string.concat(dir, "/context.json"));
        ctx = Ctx(
            vm.parseJsonString(c, ".source"),
            vm.parseJsonUint(c, ".chainId"),
            vm.parseJsonUint(c, ".forkBlock"),
            vm.parseJsonUint(c, ".simulationBlock"),
            vm.parseJsonBytes32(c, ".blockHash")
        );
        calls = vm.readFile(string.concat(dir, "/calls.json"));
        uint256 n = vm.parseJsonUint(c, ".controlCount");
        string memory out = "[";
        for (uint256 i = 0; i < n; i++) {
            out = string.concat(out, _one(string.concat("[", vm.toString(i), "]")), i + 1 == n ? "]" : ",");
        }
        vm.writeFile(vm.envOr("BURSAR_RECORDS_OUT", string.concat(dir, "/records.json")), out);
    }

    function _field(string memory k, string memory name) internal pure returns (string memory) {
        return string.concat(k, ".", name);
    }

    function _one(string memory k) internal returns (string memory) {
        string memory id = vm.parseJsonString(calls, _field(k, "controlId"));
        string memory baselineId = vm.parseJsonString(calls, _field(k, "baselineId"));
        Expectation memory e = Expectation(
            ExpectKind(vm.parseJsonUint(calls, _field(k, "expectedKind"))),
            bytes4(vm.parseJsonBytes(calls, _field(k, "expectedSelector"))),
            uint8(vm.parseJsonUint(calls, _field(k, "expectedStatus")))
        );
        CallDesc memory d;
        d.chainId = ctx.chainId;
        d.blockNumber = ctx.simulationBlock;
        d.blockHash = ctx.blockHash;
        d.caller = agent;
        d.roles = roles;
        d.roleKey = roleKey;
        d.target = vm.parseJsonAddress(calls, _field(k, "target"));
        d.data = vm.parseJsonBytes(calls, _field(k, "calldata"));

        (RawResult memory r, string memory raw) = _response(id);
        Baseline memory b;
        if (bytes(baselineId).length != 0 && keccak256(bytes(baselineId)) == keccak256(bytes(positiveId))) {
            b = positive;
        }
        Verdict memory v = Classifier.classify(e, r, d, b, _fieldOf(k));
        if (bytes(positiveId).length == 0 && bytes(baselineId).length == 0 && e.kind == ExpectKind.AuthorizedSuccess) {
            positive.present = true;
            positive.outcome = v.outcome;
            positive.call = d;
            positiveId = id;
        }
        return _record(k, id, baselineId, d, raw, v);
    }

    /// @dev The field a control changes: one of the Classifier's own fields, never a free range.
    function _fieldOf(string memory k) internal view returns (Field) {
        uint256 f = vm.parseJsonUint(calls, _field(k, "field"));
        return f > uint8(type(Field).max) ? Field.None : Field(f);
    }

    function _fieldName(Field f) internal pure returns (string memory) {
        if (f == Field.Recipient) return "recipient";
        if (f == Field.AmountOutMin) return "amountOutMin";
        if (f == Field.HopFloor) return "minHopPriceX36[0]";
        return "";
    }

    function _record(
        string memory k,
        string memory id,
        string memory baselineId,
        CallDesc memory d,
        string memory raw,
        Verdict memory v
    ) internal returns (string memory) {
        string memory o = string.concat("record-", id);
        vm.serializeString(o, "controlId", id);
        vm.serializeString(o, "baselineId", baselineId);
        vm.serializeString(o, "source", ctx.source);
        vm.serializeString(o, "scenario", vm.parseJsonString(calls, _field(k, "scenario")));
        vm.serializeUint(o, "chainId", ctx.chainId);
        vm.serializeUint(o, "observedChainId", observedChainId);
        vm.serializeString(o, "changedField", _fieldName(_fieldOf(k)));
        vm.serializeUint(o, "forkBlock", ctx.forkBlock);
        vm.serializeUint(o, "simulationBlock", ctx.simulationBlock);
        vm.serializeBytes32(o, "blockHash", ctx.blockHash);
        vm.serializeAddress(o, "safe", safe);
        vm.serializeAddress(o, "roles", roles);
        vm.serializeBytes32(o, "roleKey", roleKey);
        vm.serializeAddress(o, "caller", agent);
        vm.serializeAddress(o, "target", d.target);
        vm.serializeBytes(o, "calldata", d.data);
        vm.serializeString(o, "expected", vm.parseJsonString(calls, _field(k, "expected")));
        vm.serializeString(o, "rawResult", raw);
        vm.serializeString(o, "decoded", _decodedJson(id, v));
        vm.serializeString(o, "enforcementLayer", _layer(v.layer));
        vm.serializeString(o, "outcome", _outcome(v.outcome));
        return vm.serializeString(o, "cause", v.cause);
    }

    /// @dev Reads the response the launcher normalised from the structured JSON-RPC reply:
    /// {"kind": "result" | "revert" | "infra", "data": "0x..", "cause": ".."}.
    function _response(string memory id) internal returns (RawResult memory r, string memory raw) {
        string memory j = vm.readFile(string.concat(dir, "/responses/", id, ".json"));
        string memory kind = vm.parseJsonString(j, ".kind");
        observedChainId = vm.parseJsonUint(j, ".observedChainId");
        raw = vm.parseJsonString(j, ".data");
        if (keccak256(bytes(kind)) == keccak256("infra")) {
            r.infraFailure = vm.parseJsonString(j, ".cause");
            return (r, raw);
        }
        r.success = keccak256(bytes(kind)) == keccak256("result");
        r.data = vm.parseBytes(raw);
    }

    function _decodedJson(string memory id, Verdict memory v) internal returns (string memory) {
        string memory o = string.concat("decoded-", id);
        if (!v.decoded.present) return vm.serializeBool(o, "present", false);
        vm.serializeBool(o, "present", true);
        vm.serializeString(
            o, "where", v.decoded.outer ? "outer revert of the Roles call" : "inner data returned by Roles"
        );
        vm.serializeBool(o, "wrappedInExecutionFailed", v.decoded.wrapped);
        vm.serializeBytes(o, "selector", abi.encodePacked(v.decoded.selector));
        string[] memory args = new string[](v.decoded.argCount > 3 ? 3 : v.decoded.argCount);
        for (uint256 i = 0; i < args.length; i++) {
            args[i] = vm.toString(v.decoded.args[i]);
        }
        vm.serializeString(o, "args", args);
        if (bytes(v.decoded.message).length != 0) vm.serializeString(o, "message", v.decoded.message);
        if (v.decoded.selector == K.CONDITION_VIOLATION && v.decoded.args[0] < K.STATUS_COUNT) {
            vm.serializeString(o, "status", K.statusName(uint8(v.decoded.args[0])));
        }
        return vm.serializeString(o, "error", v.decoded.name);
    }

    function _outcome(Outcome o) internal pure returns (string memory) {
        if (o == Outcome.AuthorizedSuccess) return "authorized action succeeded";
        if (o == Outcome.ExpectedRejection) return "expected rejection";
        if (o == Outcome.UnexpectedSuccess) return "unexpected success";
        return "inconclusive";
    }

    function _layer(Layer l) internal pure returns (string memory) {
        if (l == Layer.None) return "none";
        if (l == Layer.Roles) return "roles";
        if (l == Layer.Downstream) return "downstream";
        return "unknown";
    }
}
