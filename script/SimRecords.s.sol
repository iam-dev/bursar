// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {IRoles, Status} from "../src/interfaces/IRoles.sol";
import {IERC20} from "../src/interfaces/IPermit2.sol";
import {ExperimentalWethUsdcPreset as P, SpikeParams as S} from "../src/presets/ExperimentalWethUsdcPreset.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";
import {NamedControls as N} from "../src/sim/NamedControls.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";
import {RevokeMembership} from "../src/presets/RevokeMembership.sol";
import {RaiseAllowance} from "../src/presets/RaiseAllowance.sol";
import {ISafe} from "../src/interfaces/ISafe.sol";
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
/// buildNamed(): #12. Reads the local fork and writes the six named controls for a fixture of the
///             demonstration preset (src/sim/NamedControls.sol) to <dir>/calls.json, and the block
///             it read to <dir>/build.json. Used by app/record/record.test.ts.
/// build():    reads the local fork (through the launcher's loopback URL) and writes the controls'
///             calldata to <dir>/calls.json.
/// classify(): offline. Reads <dir>/calls.json, <dir>/context.json and the normalised JSON-RPC
///             responses in <dir>/responses/, runs the Classifier and writes the evidence records.
contract SimRecords is Script {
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
        bytes memory swapData = _swap(safe, S.MIN_OUT, S.FLOOR_X36);
        uint256 before = IERC20(A.USDC).balanceOf(safe);
        vm.prank(agent);
        (bool ok,) =
            IRoles(roles).execTransactionWithRoleReturnData(A.UNIVERSAL_ROUTER_2_1_2, 0, swapData, 0, roleKey, false);
        uint256 usdcOut = IERC20(A.USDC).balanceOf(safe) - before;
        require(ok && usdcOut > 0, "positive control did not execute in the build step");
        uint256 achievable = usdcOut * 1e36 / S.AMOUNT_IN;

        string memory out = "[";
        out = string.concat(
            out,
            _call("positive", "", "fixture", false, ExpectKind.AuthorizedSuccess, bytes4(0), 0, Field.None, swapData),
            ","
        );
        out = string.concat(
            out,
            _call(
                "recipient-agent",
                "positive",
                "fixture",
                false,
                ExpectKind.RolesRejection,
                K.CONDITION_VIOLATION,
                uint8(Status.ParameterNotAllowed),
                Field.Recipient,
                _swap(agent, S.MIN_OUT, S.FLOOR_X36)
            ),
            ","
        );
        out = string.concat(
            out,
            _call(
                "per-hop-floor",
                "positive",
                "fixture",
                false,
                ExpectKind.DownstreamRejection,
                K.V3_TOO_LITTLE_RECEIVED_PER_HOP,
                0,
                Field.HopFloor,
                _swap(safe, S.MIN_OUT, achievable + 1)
            ),
            ","
        );
        out = string.concat(
            out,
            _call(
                "minimum-output",
                "positive",
                "fixture",
                false,
                ExpectKind.DownstreamRejection,
                K.V3_TOO_LITTLE_RECEIVED,
                0,
                Field.AmountOutMin,
                _swap(safe, usdcOut + 1, S.FLOOR_X36)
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
                true,
                ExpectKind.AuthorizedSuccess,
                bytes4(0),
                0,
                Field.None,
                swapData
            ),
            "]"
        );
        vm.writeFile(string.concat(dir, "/calls.json"), out);
    }

    function buildNamed() external {
        _loadFixture();
        U.Params memory p = U.demoParams();
        require(roleKey == p.roleKey, "the fixture's role is not the demonstration preset's role");
        (,,, uint128 balance,) = IRoles(roles).allowances(p.allowanceKey);
        N.Control[6] memory c = N.build(p, safe, agent, balance, block.timestamp + 1 hours);
        string memory out = "[";
        for (uint256 i = 0; i < N.COUNT; i++) {
            out = string.concat(out, _serialize(c[i], false), i + 1 == N.COUNT ? "]" : ",");
        }
        vm.writeFile(string.concat(dir, "/calls.json"), out);
        vm.serializeUint("build", "blockNumber", block.number);
        vm.serializeUint("build", "allowanceBalance", balance);
        vm.writeJson(vm.serializeUint("build", "timestamp", block.timestamp), string.concat(dir, "/build.json"));
    }

    /// @notice #13: the owner's revocation of the fixture agent's membership, as the Safe
    /// transaction the fixture owner sends (RevokeMembership, the one encoder; pre-approved
    /// signature r = owner, s = 0, v = 1, valid when the owner is the sender). Writes
    /// <dir>/revocation.json {to, data}. Builds calldata only; the recording sends it on the
    /// loopback anvil.
    function buildRevocation() external {
        _loadFixture();
        address owner = vm.parseJsonAddress(vm.readFile(string.concat(dir, "/fixture.json")), ".owner");
        U.OwnerCall memory c = RevokeMembership.call(roles, agent, roleKey);
        bytes memory sig = abi.encodePacked(uint256(uint160(owner)), uint256(0), uint8(1));
        bytes memory data =
            abi.encodeCall(ISafe.execTransaction, (c.to, 0, c.data, 0, 0, 0, 0, address(0), payable(address(0)), sig));
        vm.serializeAddress("revocation", "to", safe);
        vm.writeJson(vm.serializeBytes("revocation", "data", data), string.concat(dir, "/revocation.json"));
    }

    /// @notice #15: the owner's allowance raise to 0.10 WETH on the fixture's preset allowance key
    /// (RaiseAllowance, the one encoder), as the Safe transaction the fixture owner sends, with the
    /// same pre-approved signature as buildRevocation(). Writes <dir>/drift.json {to, data}. Builds
    /// calldata only; the recording sends it on the loopback anvil.
    function buildDrift() external {
        _loadFixture();
        address owner = vm.parseJsonAddress(vm.readFile(string.concat(dir, "/fixture.json")), ".owner");
        U.Params memory p = U.demoParams();
        require(roleKey == p.roleKey, "the fixture's role is not the demonstration preset's role");
        U.OwnerCall memory c = RaiseAllowance.call(roles, p.allowanceKey, 0.1 ether);
        bytes memory sig = abi.encodePacked(uint256(uint160(owner)), uint256(0), uint8(1));
        bytes memory data =
            abi.encodeCall(ISafe.execTransaction, (c.to, 0, c.data, 0, 0, 0, 0, address(0), payable(address(0)), sig));
        vm.serializeAddress("drift", "to", safe);
        vm.writeJson(vm.serializeBytes("drift", "data", data), string.concat(dir, "/drift.json"));
    }

    /// @notice #13: the one control after revocation, with the deadline of the BEFORE build
    /// (BURSAR_SIM_DEADLINE) so that its calldata is byte-identical to BEFORE's authorized swap.
    function buildRevoked() external {
        _loadFixture();
        U.Params memory p = U.demoParams();
        require(roleKey == p.roleKey, "the fixture's role is not the demonstration preset's role");
        N.Control memory c = N.revoked(p, safe, vm.envUint("BURSAR_SIM_DEADLINE"));
        vm.writeFile(string.concat(dir, "/calls.json"), string.concat("[", _serialize(c, false), "]"));
        vm.serializeUint("build", "blockNumber", block.number);
        vm.writeJson(vm.serializeUint("build", "timestamp", block.timestamp), string.concat(dir, "/build.json"));
    }

    /// @notice #33: one proposed action from the agent, written as one call that expects
    /// AuthorizedSuccess (the agent intends it to execute), with no baseline and no field, so the
    /// unchanged classify() never attributes a rejection to a field. Reads BURSAR_ACTION_TO and
    /// BURSAR_ACTION_DATA; value 0 and operation Call only (other actions are refused before this).
    function buildAction() external {
        _loadFixture();
        N.Control memory c;
        c.id = "proposed-action";
        c.scenario = "the action the agent proposed";
        c.target = vm.envAddress("BURSAR_ACTION_TO");
        c.data = vm.parseBytes(vm.envString("BURSAR_ACTION_DATA"));
        c.kind = ExpectKind.AuthorizedSuccess;
        vm.writeFile(string.concat(dir, "/calls.json"), string.concat("[", _serialize(c, false), "]"));
        vm.serializeUint("build", "blockNumber", block.number);
        vm.writeJson(vm.serializeUint("build", "timestamp", block.timestamp), string.concat(dir, "/build.json"));
    }

    /// @notice #14: the demonstration agent's swap of BURSAR_SWAP_AMOUNT WETH, built with the
    /// preset's own calldata builder (as NamedControls.swap), recipient the Safe, deadline one hour
    /// after this block, minimum output BURSAR_SWAP_MIN_OUT (default NamedControls.MIN_OUT; tests use
    /// an unreachable one for a downstream failure). Writes <dir>/swap.json {to, data}. Builds calldata only.
    function buildSwap() external {
        _loadFixture();
        U.Params memory p = U.demoParams();
        require(roleKey == p.roleKey, "the fixture's role is not the demonstration preset's role");
        uint256 minOut = vm.envOr("BURSAR_SWAP_MIN_OUT", N.MIN_OUT);
        bytes memory data =
            U.swapCalldata(p, safe, vm.envUint("BURSAR_SWAP_AMOUNT"), minOut, p.floorX36, block.timestamp + 1 hours);
        vm.serializeAddress("swap", "to", U.ROUTER);
        vm.writeJson(vm.serializeBytes("swap", "data", data), string.concat(dir, "/swap.json"));
    }

    function _swap(address recipient, uint256 minOut, uint256 hopFloor) internal view returns (bytes memory) {
        return P.swapCalldata(recipient, S.AMOUNT_IN, minOut, hopFloor, deadline);
    }

    /// @dev The expectation as shown in the record, derived from what the classifier is given.
    function _label(ExpectKind kind, bytes4 selector, uint8 status) internal pure returns (string memory) {
        if (kind == ExpectKind.AuthorizedSuccess) return "AuthorizedSuccess";
        (string memory name,) = K.describe(selector);
        if (kind == ExpectKind.DownstreamRejection) return string.concat("DownstreamRejection(", name, ")");
        if (selector != K.CONDITION_VIOLATION) return string.concat("RolesRejection(", name, ")");
        return string.concat("RolesRejection(", name, ": ", K.statusName(status), ")");
    }

    function _call(
        string memory id,
        string memory baselineId,
        string memory scenario,
        bool zeroSafeWeth,
        ExpectKind kind,
        bytes4 selector,
        uint8 status,
        Field field,
        bytes memory data
    ) internal returns (string memory) {
        N.Control memory c;
        c.id = id;
        c.baselineId = baselineId;
        c.scenario = scenario;
        c.target = A.UNIVERSAL_ROUTER_2_1_2;
        c.data = data;
        c.kind = kind;
        c.selector = selector;
        c.status = status;
        c.field = field;
        return _serialize(c, zeroSafeWeth);
    }

    /// @dev One call as classify() reads it. Every call is made with value 0 and operation Call;
    /// `expectedInfo` is written only when a control requires it (#12, F4).
    function _serialize(N.Control memory c, bool zeroSafeWeth) internal returns (string memory) {
        string memory o = string.concat("call-", c.id);
        vm.serializeString(o, "controlId", c.id);
        vm.serializeString(o, "baselineId", c.baselineId);
        vm.serializeString(o, "scenario", c.scenario);
        vm.serializeUint(o, "expectedKind", uint8(c.kind));
        vm.serializeBytes(o, "expectedSelector", abi.encodePacked(c.selector));
        vm.serializeUint(o, "expectedStatus", c.status);
        vm.serializeString(o, "expected", _label(c.kind, c.selector, c.status));
        if (c.expectedInfo != bytes32(0)) vm.serializeBytes32(o, "expectedInfo", c.expectedInfo);
        vm.serializeBool(o, "zeroSafeWeth", zeroSafeWeth);
        vm.serializeUint(o, "field", uint8(c.field));
        vm.serializeAddress(o, "target", c.target);
        vm.serializeBytes(o, "calldata", c.data);
        return vm.serializeBytes(
            o,
            "rolesCalldata",
            abi.encodeCall(IRoles.execTransactionWithRoleReturnData, (c.target, 0, c.data, 0, roleKey, false))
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
        bytes32 info = _expectedInfo(k);
        if (info != bytes32(0)) v = Classifier.requireInfo(v, info); // #12, F4
        if (bytes(positiveId).length == 0 && bytes(baselineId).length == 0 && e.kind == ExpectKind.AuthorizedSuccess) {
            positive.present = true;
            positive.outcome = v.outcome;
            positive.call = d;
            positiveId = id;
        }
        return _record(k, id, baselineId, d, raw, v, info);
    }

    /// @dev #12: the allowance key an AllowanceExceeded rejection must name; zero when not given
    /// (the #5 calls carry no such key).
    function _expectedInfo(string memory k) internal view returns (bytes32) {
        string memory key = _field(k, "expectedInfo");
        return vm.keyExistsJson(calls, key) ? vm.parseJsonBytes32(calls, key) : bytes32(0);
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
        if (f == Field.AmountIn) return "amountIn";
        if (f == Field.PathHead) return "path (input token, fee)";
        if (f == Field.PayerIsUser) return "payerIsUser";
        if (f == Field.Commands) return "commands";
        return "";
    }

    function _record(
        string memory k,
        string memory id,
        string memory baselineId,
        CallDesc memory d,
        string memory raw,
        Verdict memory v,
        bytes32 info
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
        vm.serializeUint(o, "value", d.value);
        vm.serializeString(o, "operation", d.operation == 0 ? "call" : "delegatecall");
        vm.serializeBytes(o, "calldata", d.data);
        vm.serializeString(o, "expected", vm.parseJsonString(calls, _field(k, "expected")));
        if (info != bytes32(0)) vm.serializeBytes32(o, "expectedInfo", info);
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
