// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SpikeFixture} from "./utils/SpikeFixture.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {IRoles, Status} from "../src/interfaces/IRoles.sol";
import {IERC20} from "../src/interfaces/IPermit2.sol";
import {ExperimentalWethUsdcPreset as P, SwapLayout} from "../src/presets/ExperimentalWethUsdcPreset.sol";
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

/// #5.4 Permission rejection versus downstream failure, on the #4 fixture at the pinned block.
/// Every control starts from the same snapshot and goes through
/// execTransactionWithRoleReturnData(..., shouldRevert = false) as the agent.
contract AttributionTest is SpikeFixture {
    // Byte positions in execute(commands, inputs, deadline) calldata for one V3_SWAP_EXACT_IN.
    uint256 internal constant RECIPIENT_AT = SwapLayout.RECIPIENT_AT;
    uint256 internal constant MIN_OUT_AT = SwapLayout.AMOUNT_OUT_MIN_AT;
    uint256 internal constant HOP_FLOOR_AT = SwapLayout.HOP_FLOOR_AT;

    uint256 internal start; // snapshot: the one starting state
    uint256 internal deadline;
    bytes32 internal stateId;

    function setUp() public override {
        super.setUp();
        deadline = block.timestamp + 600;
        stateId = keccak256(abi.encode(blockhash(block.number - 1), "fixture"));
        start = vm.snapshotState();
    }

    function _swap(address recipient, uint256 minOut, uint256 hopFloor) internal view returns (bytes memory) {
        return P.swapCalldata(recipient, AMOUNT_IN, minOut, hopFloor, deadline);
    }

    function _desc(bytes memory data) internal view returns (CallDesc memory c) {
        c.chainId = block.chainid;
        c.blockNumber = block.number;
        c.blockHash = stateId;
        c.caller = agent;
        c.roles = address(roles);
        c.roleKey = ROLE_KEY;
        c.target = A.UNIVERSAL_ROUTER_2_1_2;
        c.data = data;
    }

    function _simulate(bytes memory data, bool shouldRevert) internal returns (RawResult memory r) {
        vm.prank(agent);
        (r.success, r.data) = address(roles)
            .call(
                abi.encodeCall(
                    IRoles.execTransactionWithRoleReturnData,
                    (A.UNIVERSAL_ROUTER_2_1_2, 0, data, 0, ROLE_KEY, shouldRevert)
                )
            );
    }

    /// Runs the positive control from the starting state and returns it as the baseline,
    /// with the USDC it produced. Leaves the state reverted to the start.
    function _baseline() internal returns (Baseline memory b, uint256 usdcOut) {
        vm.revertToState(start);
        bytes memory data = _swap(address(safe), MIN_OUT, FLOOR_X36);
        uint256 before = IERC20(A.USDC).balanceOf(address(safe));
        RawResult memory r = _simulate(data, false);
        usdcOut = IERC20(A.USDC).balanceOf(address(safe)) - before;
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, _desc(data), b, Field.None);
        b.present = true;
        b.outcome = v.outcome;
        b.call = _desc(data);
        vm.revertToState(start);
    }

    function _assertUntouched() internal view {
        assertEq(IERC20(A.USDC).balanceOf(address(safe)), 0, "Safe USDC unchanged");
        assertEq(IERC20(A.USDC).balanceOf(agent), 0, "agent USDC");
        assertEq(_allowanceBalance(), BUDGET, "Roles allowance unchanged");
    }

    function _log(string memory control, Verdict memory v) internal {
        emit log_named_string(control, v.cause);
        emit log_named_uint(
            "  outcome (0 inconclusive, 1 succeeded, 2 expected rejection, 3 unexpected success)", uint8(v.outcome)
        );
        emit log_named_uint("  layer (0 unknown, 1 none, 2 roles, 3 downstream)", uint8(v.layer));
        if (v.decoded.present) emit log_named_string("  decoded error", v.decoded.name);
        if (bytes(v.decoded.message).length != 0) emit log_named_string("  message", v.decoded.message);
    }

    function test_calldataLayout() public view {
        bytes memory d = _swap(address(safe), MIN_OUT, FLOOR_X36);
        assertEq(d.length, SwapLayout.LENGTH);
        assertEq(bytes4(d), SwapLayout.EXECUTE);
        assertEq(_wordAt(d, RECIPIENT_AT), uint256(uint160(address(safe))));
        assertEq(_wordAt(d, MIN_OUT_AT), MIN_OUT);
        assertEq(_wordAt(d, HOP_FLOOR_AT), FLOOR_X36);
        // #6.1: the four positions added for the parameter controls
        assertEq(_wordAt(d, SwapLayout.AMOUNT_IN_AT), AMOUNT_IN);
        assertEq(_wordAt(d, SwapLayout.PAYER_IS_USER_AT), 1);
        assertEq(_wordAt(d, SwapLayout.COMMANDS_AT), uint256(P.V3_SWAP_EXACT_IN) << 248);
        assertEq(_wordAt(d, SwapLayout.COMMANDS_AT - 32), 1, "commands length");
        assertEq(_wordAt(d, SwapLayout.PATH_HEAD_AT - 32), 43, "path length");
        assertEq(
            bytes32(_wordAt(d, SwapLayout.PATH_HEAD_AT)),
            bytes32(abi.encodePacked(A.WETH, P.FEE, bytes9(bytes20(A.USDC)))),
            "first path word = input token, fee, first 9 bytes of the output token"
        );
    }

    function test_positive() public {
        (Baseline memory b, uint256 usdcOut) = _baseline();
        assertEq(uint8(b.outcome), uint8(Outcome.AuthorizedSuccess));
        assertGt(usdcOut, MIN_OUT);
        emit log_named_uint("USDC out (6 decimals)", usdcOut);
        emit log_named_uint("achievable price X36", usdcOut * 1e36 / AMOUNT_IN);
    }

    function test_recipient_isRolesRejection() public {
        (Baseline memory b,) = _baseline();
        bytes memory data = _swap(agent, MIN_OUT, FLOOR_X36);
        RawResult memory r = _simulate(data, false);
        Expectation memory e =
            Expectation(ExpectKind.RolesRejection, K.CONDITION_VIOLATION, uint8(Status.ParameterNotAllowed));

        Verdict memory v = Classifier.classify(e, r, _desc(data), b, Field.Recipient);
        _log("recipient", v);
        assertEq(uint8(v.outcome), uint8(Outcome.ExpectedRejection), v.cause);
        assertEq(uint8(v.layer), uint8(Layer.Roles));
        assertTrue(v.decoded.outer);
        _assertUntouched();
        assertEq(IERC20(A.WETH).balanceOf(address(safe)), SAFE_WETH);

        // Without the validated comparison the same rejection is not attributable.
        Baseline memory none;
        v = Classifier.classify(e, r, _desc(data), none, Field.Recipient);
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive), "no baseline");
        v = Classifier.classify(e, r, _desc(data), b, Field.AmountOutMin);
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive), "wrong field declared");
    }

    /// #4 criterion 17: only minHopPriceX36[0] is raised above the achievable price;
    /// amountOutMin is unchanged. Roles allows it (the floor is above the owner's minimum);
    /// the router's per-hop check rejects it.
    function test_perHopFloor_isRouterRejection() public {
        (Baseline memory b, uint256 usdcOut) = _baseline();
        uint256 achievable = usdcOut * 1e36 / AMOUNT_IN;
        uint256 floor = achievable + 1;
        bytes memory data = _swap(address(safe), MIN_OUT, floor);
        RawResult memory r = _simulate(data, false);
        assertTrue(r.success, "Roles allowed the call: no outer revert");

        Verdict memory v = Classifier.classify(
            Expectation(ExpectKind.DownstreamRejection, K.V3_TOO_LITTLE_RECEIVED_PER_HOP, 0),
            r,
            _desc(data),
            b,
            Field.HopFloor
        );
        _log("per-hop floor", v);
        assertEq(uint8(v.outcome), uint8(Outcome.ExpectedRejection), v.cause);
        assertEq(uint8(v.layer), uint8(Layer.Downstream));
        assertFalse(v.decoded.outer);
        assertEq(v.decoded.selector, K.V3_TOO_LITTLE_RECEIVED_PER_HOP);
        assertEq(v.decoded.args[0], 0, "hopIndex");
        assertEq(v.decoded.args[1], floor, "minPrice = the supplied floor");
        assertEq(v.decoded.args[2], achievable, "price = the achievable price");
        assertLt(v.decoded.args[2], v.decoded.args[1]);
        emit log_named_uint("  wrapped in ExecutionFailed (1 = yes)", v.decoded.wrapped ? 1 : 0);
        _assertUntouched();
        assertEq(IERC20(A.WETH).balanceOf(address(safe)), SAFE_WETH);

        // The two router checks are not interchangeable.
        v = Classifier.classify(
            Expectation(ExpectKind.DownstreamRejection, K.V3_TOO_LITTLE_RECEIVED, 0), r, _desc(data), b, Field.HopFloor
        );
        assertEq(
            uint8(v.outcome), uint8(Outcome.Inconclusive), "per-hop error does not satisfy a minimum-output control"
        );
        // And it is never a permission rejection.
        v = Classifier.classify(
            Expectation(ExpectKind.RolesRejection, K.CONDITION_VIOLATION, uint8(Status.ParameterNotAllowed)),
            r,
            _desc(data),
            b,
            Field.HopFloor
        );
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive));
    }

    /// A separate control: only amountOutMin is raised. Says nothing about the per-hop floor.
    function test_minimumOutput_isRouterRejection() public {
        (Baseline memory b, uint256 usdcOut) = _baseline();
        bytes memory data = _swap(address(safe), usdcOut + 1, FLOOR_X36);
        RawResult memory r = _simulate(data, false);
        assertTrue(r.success, "Roles allowed the call");
        Verdict memory v = Classifier.classify(
            Expectation(ExpectKind.DownstreamRejection, K.V3_TOO_LITTLE_RECEIVED, 0),
            r,
            _desc(data),
            b,
            Field.AmountOutMin
        );
        _log("minimum output", v);
        assertEq(uint8(v.outcome), uint8(Outcome.ExpectedRejection), v.cause);
        assertEq(uint8(v.layer), uint8(Layer.Downstream));
        _assertUntouched();
    }

    /// Separate scenario "safe-without-weth": state differs, calldata is the positive control's.
    function test_unrelatedFailure_isInconclusive() public {
        vm.revertToState(start);
        deal(A.WETH, address(safe), 0);
        bytes memory data = _swap(address(safe), MIN_OUT, FLOOR_X36);
        RawResult memory r = _simulate(data, false);
        Baseline memory none;
        Verdict memory v = Classifier.classify(
            Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, _desc(data), none, Field.None
        );
        _log("unrelated failure (Safe has no WETH)", v);
        emit log_named_bytes("  raw result", r.data);
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive), v.cause);
        assertEq(uint8(v.layer), uint8(Layer.Downstream), "Roles allowed it; the failure is downstream");
        _assertUntouched();

        // Classified against a Roles expectation it is still not a permission rejection.
        v = Classifier.classify(
            Expectation(ExpectKind.RolesRejection, K.CONDITION_VIOLATION, uint8(Status.ParameterNotAllowed)),
            r,
            _desc(data),
            none,
            Field.Recipient
        );
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive));
    }

    /// shouldRevert = true hides the downstream cause behind ModuleTransactionFailed.
    function test_shouldRevertTrue_hidesTheCause() public {
        (Baseline memory b, uint256 usdcOut) = _baseline();
        bytes memory data = _swap(address(safe), MIN_OUT, usdcOut * 1e36 / AMOUNT_IN + 1);
        RawResult memory r = _simulate(data, true);
        assertFalse(r.success);
        assertEq(bytes4(r.data), K.MODULE_TRANSACTION_FAILED);
        Verdict memory v = Classifier.classify(
            Expectation(ExpectKind.DownstreamRejection, K.V3_TOO_LITTLE_RECEIVED_PER_HOP, 0),
            r,
            _desc(data),
            b,
            Field.HopFloor
        );
        _log("per-hop floor with shouldRevert = true", v);
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive));
    }

    function _wordAt(bytes memory d, uint256 at) internal pure returns (uint256 w) {
        assembly {
            w := mload(add(add(d, 32), at))
        }
    }
}
