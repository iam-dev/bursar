// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ParameterControlBase} from "../ParameterControls.t.sol";
import {PresetLiterals} from "../UniswapPreset.t.sol";
import {Status} from "../../src/interfaces/IRoles.sol";
import {KnownErrors as K} from "../../src/sim/KnownErrors.sol";
import {
    Classifier,
    Layer,
    ExpectKind,
    Expectation,
    CallDesc,
    Baseline,
    Field,
    RawResult,
    Verdict
} from "../../src/sim/Classifier.sol";

/// @notice #8 Shared state and helpers of the allowance tests. The agent's role is the #7 preset
/// (WETH to USDC, fee 500). The Safe's WETH and both approvals are raised to SAFE_FUNDS and the
/// Permit2 approval does not expire, so the Roles allowance is the only cap that binds, also
/// after time is warped. Each test sets the allowance it needs with the owner's setAllowance.
///
/// A spend has one of three outcomes, never merged (execution condition X2):
///   REJECTED  Roles rejected the call for the allowance: the exact error bytes, nothing changed
///   EXECUTED  Roles allowed it and the swap executed
///   FAILED    Roles allowed it and the swap failed downstream
abstract contract AllowanceBase is ParameterControlBase, PresetLiterals {
    uint256 internal constant SAFE_FUNDS = 100 ether;
    uint256 internal constant VIABLE_MIN = 1e12;
    uint256 internal constant VIABLE_MAX = 1 ether;

    uint8 internal constant REJECTED = 0;
    uint8 internal constant EXECUTED = 1;
    uint8 internal constant FAILED = 2;

    Baseline internal none;
    uint64 internal t0;

    function _prepareState() internal virtual override {
        deal(L_WETH, address(safe), SAFE_FUNDS);
        _safeCall(L_WETH, abi.encodeWithSignature("approve(address,uint256)", L_PERMIT2, SAFE_FUNDS));
        _safeCall(
            L_PERMIT2,
            abi.encodeWithSignature(
                "approve(address,address,uint160,uint48)", L_WETH, L_ROUTER, uint160(SAFE_FUNDS), type(uint48).max
            )
        );
        t0 = uint64(vm.getBlockTimestamp());
    }

    function _stateName() internal pure virtual override returns (string memory) {
        return "fixture + Safe WETH and approvals raised to 100 WETH, Permit2 approval without expiry";
    }

    function _now() internal view returns (uint64) {
        return uint64(vm.getBlockTimestamp());
    }

    // ----- owner -----

    function _setAllowanceFor(
        bytes32 key,
        uint128 balance,
        uint128 maxRefill,
        uint128 refill,
        uint64 period,
        uint64 timestamp
    ) internal {
        _safeCall(
            address(roles),
            abi.encodeWithSignature(
                "setAllowance(bytes32,uint128,uint128,uint128,uint64,uint64)",
                key,
                balance,
                maxRefill,
                refill,
                period,
                timestamp
            )
        );
    }

    function _setAllowance(uint128 balance, uint128 maxRefill, uint128 refill, uint64 period, uint64 timestamp)
        internal
    {
        _setAllowanceFor(L_ALLOWANCE_KEY, balance, maxRefill, refill, period, timestamp);
    }

    // ----- reading the record -----

    function _storedFor(bytes32 key) internal view returns (bytes memory) {
        (uint128 refill, uint128 maxRefill, uint64 period, uint128 balance, uint64 timestamp) = roles.allowances(key);
        return abi.encode(refill, maxRefill, period, balance, timestamp);
    }

    function _assertStored(uint128 balance, uint64 timestamp) internal view {
        (,,, uint128 b, uint64 t) = roles.allowances(L_ALLOWANCE_KEY);
        assertEq(b, balance, "stored balance");
        assertEq(t, timestamp, "stored timestamp");
    }

    // ----- spending -----

    function _swapCall(uint256 amountIn, uint256 amountOutMin) internal returns (CallDesc memory) {
        deadline = vm.getBlockTimestamp() + 600;
        Swap memory s = _positive();
        s.amountIn = amountIn;
        s.amountOutMin = amountOutMin;
        return _router(_encode(s));
    }

    function _exceededBytes(bytes32 key) internal pure returns (bytes memory) {
        return abi.encodeWithSignature("ConditionViolation(uint8,bytes32)", uint8(Status.AllowanceExceeded), key);
    }

    /// @dev Sends the call and sorts the result into the three outcomes. Any other outer revert
    /// fails the test: it would be neither an allowance rejection nor an allowed call.
    function _outcome(CallDesc memory c) internal returns (uint8, RawResult memory r) {
        r = _exec(c);
        if (!r.success) {
            assertEq(r.data, _exceededBytes(L_ALLOWANCE_KEY), "outer revert other than AllowanceExceeded");
            return (REJECTED, r);
        }
        (bool inner,) = abi.decode(r.data, (bool, bytes));
        return (inner ? EXECUTED : FAILED, r);
    }

    /// The permitted swap of `amountIn` with amountOutMin = 1.
    function _spend(uint256 amountIn) internal returns (uint8 outcome) {
        (outcome,) = _outcome(_swapCall(amountIn, 1));
    }

    /// Allowed by Roles (amountOutMin > 0) and certain to fail in the router: no pool pays 2**255.
    function _spendFailing(uint256 amountIn) internal returns (uint8 outcome, RawResult memory r, CallDesc memory c) {
        c = _swapCall(amountIn, 1 << 255);
        (outcome, r) = _outcome(c);
    }

    /// Roles allowed the swap, it executed, exactly `amountIn` WETH left the Safe, USDC arrived
    /// at or above the owner floor, and the stored balance fell by `amountIn` from the effective
    /// balance (checked by the caller through _assertStored where the numbers are literals).
    function _assertSpent(uint256 amountIn) internal {
        State memory b = _state();
        assertEq(_spend(amountIn), EXECUTED, "expected an executed swap");
        State memory a = _state();
        assertEq(b.safeWeth - a.safeWeth, amountIn, "Safe WETH fell by the amount");
        assertGe((a.safeUsdc - b.safeUsdc) * 1e36, amountIn * L_FLOOR, "output at or above the owner floor");
    }

    /// Rejected by Roles with the exact AllowanceExceeded bytes; no balance, approval or field
    /// of the allowance record (timestamp included) changed.
    function _assertExceeded(uint256 amountIn) internal {
        State memory b = _state();
        bytes memory rec = _storedFor(L_ALLOWANCE_KEY);
        assertGe(b.safeWeth, amountIn, "Safe balance covers the amount");
        assertGe(b.erc20ToPermit2, amountIn, "ERC-20 approval covers the amount");
        assertGe(b.permit2ToRouter, amountIn, "Permit2 approval covers the amount");
        assertEq(_spend(amountIn), REJECTED, "expected AllowanceExceeded");
        _assertUnchanged(b);
        assertEq(_storedFor(L_ALLOWANCE_KEY), rec, "allowance record changed by a rejected call");
    }

    /// The failure of an allowed call is attributed: after Roles, in the router, V3TooLittleReceived.
    function _assertTooLittleReceived(RawResult memory r, CallDesc memory c) internal view {
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, c, none, Field.None);
        assertEq(uint8(v.layer), uint8(Layer.Downstream), "failed after Roles");
        assertEq(v.decoded.selector, K.V3_TOO_LITTLE_RECEIVED, "router V3TooLittleReceived");
    }

    /// Allowed by Roles, failed in the router with V3TooLittleReceived, no balance moved.
    function _assertFailedInside(uint256 amountIn) internal {
        State memory b = _state();
        (uint8 outcome, RawResult memory r, CallDesc memory c) = _spendFailing(amountIn);
        assertEq(outcome, FAILED, "expected an allowed call that fails downstream");
        _assertTooLittleReceived(r, c);
        State memory a = _state();
        a.rolesAllowance = b.rolesAllowance; // the stored balance may catch up with refills; asserted by the caller
        assertEq(keccak256(abi.encode(a)), keccak256(abi.encode(b)), "a failed execution moved something");
    }
}
