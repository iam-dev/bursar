// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AllowanceBase} from "./utils/AllowanceBase.sol";
import {IRoles, Status} from "../src/interfaces/IRoles.sol";
import {RawResult, Field} from "../src/sim/Classifier.sol";

/// @notice #8.2 and #8.3: the allowance of the agent's role on the deployed Roles v2.1.1, against
/// numbers worked out by hand. Unless a test says otherwise the owner has set
///   balance 0.03 WETH, cap (maxRefill) 0.05 WETH, refill 0.02 WETH every day, starting at t0.
/// "Effective" is what can be spent now; "stored" is what allowances(key) shows.
contract AllowanceBoundariesTest is AllowanceBase {
    uint128 internal constant BAL = 0.03 ether;
    uint128 internal constant CAP = 0.05 ether;
    uint128 internal constant REFILL = 0.02 ether;
    uint64 internal constant DAY = 1 days;

    function setUp() public override {
        super.setUp();
        _setAllowance(BAL, CAP, REFILL, DAY, 0);
    }

    // ----- 8.2 boundaries -----

    function test_storedRecordEqualsLiterals() public view {
        assertEq(_storedFor(L_ALLOWANCE_KEY), abi.encode(REFILL, CAP, DAY, BAL, t0));
    }

    function test_setAllowanceNormalisesZeroCapAndZeroTimestamp() public {
        _setAllowance(BAL, 0, REFILL, DAY, 0);
        assertEq(_storedFor(L_ALLOWANCE_KEY), abi.encode(REFILL, type(uint128).max, DAY, BAL, t0));
    }

    function test_exactlyAtAllowance_thenOneWei() public {
        _assertSpent(BAL);
        _assertStored(0, t0);
        _assertExceeded(1);
    }

    function test_oneWeiOver() public {
        _assertExceeded(uint256(BAL) + 1);
        _assertStored(BAL, t0);
    }

    function test_oneSecondBeforeRefill() public {
        _assertSpent(BAL);
        vm.warp(t0 + DAY - 1);
        _assertExceeded(VIABLE_MIN);
        _assertExceeded(1);
        _assertStored(0, t0);
    }

    /// Review focus 4: the refill is credited once, also for two swaps in the same second.
    function test_atRefillMoment() public {
        _assertSpent(BAL);
        vm.warp(t0 + DAY);
        _assertExceeded(uint256(REFILL) + 1);
        _assertStored(0, t0); // the rejected call stored nothing
        _assertSpent(REFILL);
        _assertStored(0, t0 + DAY);
        _assertExceeded(1);
    }

    function test_oneSecondAfterRefill() public {
        _assertSpent(BAL);
        vm.warp(t0 + DAY + 1);
        _assertExceeded(uint256(REFILL) + 1);
        _assertSpent(REFILL);
        _assertStored(0, t0 + DAY); // the grid moment, not the time of the call
    }

    function test_repeatedExecutionsAtTheSameTimestamp() public {
        _assertSpent(BAL);
        vm.warp(t0 + DAY);
        _assertSpent(0.005 ether);
        _assertSpent(0.005 ether);
        _assertSpent(0.005 ether);
        _assertStored(0.005 ether, t0 + DAY);
        _assertExceeded(0.005 ether + 1);
        _assertSpent(0.005 ether);
        _assertExceeded(1);
    }

    /// Accounting is lazy: with no call, the record does not move while the effective balance grows.
    function test_storedRecordIsStaleUntilUsed() public {
        _assertSpent(BAL);
        vm.warp(t0 + 2 * DAY + 5);
        _assertStored(0, t0);
        _assertExceeded(0.04 ether + 1);
        _assertStored(0, t0);
        _assertSpent(0.04 ether);
        _assertStored(0, t0 + 2 * DAY);
    }

    function test_refillGridDoesNotRestartAtSpend() public {
        _assertSpent(BAL);
        vm.warp(t0 + DAY + DAY / 2);
        _assertSpent(REFILL);
        vm.warp(t0 + 2 * DAY - 1);
        _assertExceeded(1);
        vm.warp(t0 + 2 * DAY); // half a day after the spend, not a whole one
        _assertSpent(REFILL);
        _assertStored(0, t0 + 2 * DAY);
    }

    function test_severalIntervalsAtOnce_cappedAtMaxRefill() public {
        _assertSpent(BAL);
        vm.warp(t0 + 10 * DAY);
        _assertExceeded(uint256(CAP) + 1); // ten refills would be 0.2
        _assertSpent(CAP);
        _assertStored(0, t0 + 10 * DAY);
    }

    function test_refillIsCutAtTheCap() public {
        vm.warp(t0 + DAY); // 0.03 + 0.02 = 0.05, the cap
        vm.warp(t0 + 2 * DAY); // would be 0.07
        _assertExceeded(uint256(CAP) + 1);
        _assertSpent(CAP);
    }

    function test_balanceAboveMaxRefillNeitherRefillsNorShrinks() public {
        _setAllowance(0.08 ether, CAP, REFILL, DAY, 0);
        vm.warp(t0 + 3 * DAY);
        _assertExceeded(0.08 ether + 1);
        _assertSpent(0.08 ether);
        _assertStored(0, t0 + 3 * DAY);
    }

    function test_periodZeroIsLifetime() public {
        _setAllowance(BAL, 0, REFILL, 0, 0);
        vm.warp(t0 + 365 * DAY);
        _assertExceeded(uint256(BAL) + 1);
        _assertSpent(BAL);
        _assertStored(0, t0);
        vm.warp(t0 + 730 * DAY);
        _assertExceeded(1);
    }

    /// Execution condition X1: a period without a refill amount gives no continuing credit.
    function test_refillZeroGivesNoContinuingCredit() public {
        _setAllowance(BAL, 0, 0, DAY, 0);
        _assertSpent(BAL);
        vm.warp(t0 + 30 * DAY);
        _assertExceeded(1);
    }

    /// Statement 9: a periodic allowance does not bound lifetime spending.
    function test_lifetimeExceedsOnePeriod() public {
        uint256 before = _state().safeWeth;
        _assertSpent(BAL);
        for (uint64 d = 1; d <= 5; d++) {
            vm.warp(t0 + d * DAY);
            _assertSpent(REFILL);
            _assertExceeded(1);
        }
        uint256 total = before - _state().safeWeth;
        assertEq(total, 0.13 ether, "0.03 + five refills of 0.02");
        assertGt(total, CAP, "more than the cap, and more than any one moment offered");
    }

    /// Amendment D: the refill amount is not a cap on spending within a period. Unused allowance
    /// accumulates up to the cap and can be spent at once.
    function test_moreThanOneRefillAmountSpentWithinOnePeriod() public {
        vm.warp(t0 + DAY + 10);
        _assertSpent(CAP); // 0.05 within the second period; the refill amount is 0.02
        assertGt(CAP, REFILL);
        vm.warp(t0 + 2 * DAY - 1);
        _assertExceeded(1);
    }

    /// An owner reset replaces the record: the remainder is not added, the new balance may be
    /// lower than the remainder, and the grid restarts at the new timestamp.
    function test_partialSpendThenOwnerReset() public {
        _assertSpent(0.01 ether); // 0.02 left
        vm.warp(t0 + 100);
        _setAllowance(0.015 ether, CAP, REFILL, DAY, 0);
        _assertStored(0.015 ether, t0 + 100);
        _assertExceeded(0.015 ether + 1); // not 0.035, and less than the 0.02 that was left
        vm.warp(t0 + DAY); // a moment of the old grid
        _assertExceeded(0.015 ether + 1);
        vm.warp(t0 + 100 + DAY - 1);
        _assertExceeded(0.015 ether + 1);
        vm.warp(t0 + 100 + DAY);
        _assertExceeded(0.035 ether + 1);
        _assertSpent(0.035 ether);
        _assertStored(0, t0 + 100 + DAY);
    }

    function test_agentCannotChangeItsAllowance() public {
        _assertSpent(BAL);
        bytes memory rec = _storedFor(L_ALLOWANCE_KEY);
        bytes memory refill = abi.encodeWithSignature(
            "setAllowance(bytes32,uint128,uint128,uint128,uint64,uint64)",
            L_ALLOWANCE_KEY,
            BAL,
            uint128(0),
            uint128(0),
            uint64(0),
            uint64(0)
        );
        vm.prank(agent);
        (bool direct, bytes memory why) = address(roles).call(refill);
        assertFalse(direct, "the agent is not the owner of Roles");
        assertEq(why, abi.encodeWithSignature("OwnableUnauthorizedAccount(address)", agent), "owner-only");
        _assertRolesRejection(
            "setAllowance through the role",
            _desc(address(roles), 0, refill, 0),
            Status.TargetAddressNotAllowed,
            none,
            Field.None
        );
        assertEq(_storedFor(L_ALLOWANCE_KEY), rec, "record unchanged");
        _assertExceeded(1);
    }

    /// Review focus 2: a timestamp in the past grants the refill moments already elapsed.
    function test_pastTimestampGrantsElapsedIntervals() public {
        _setAllowance(0, CAP, REFILL, DAY, t0 - 2 * DAY - 10);
        _assertExceeded(0.04 ether + 1);
        _assertSpent(0.04 ether);
        _assertStored(0, t0 - 10);
    }

    /// Review focus 2: a timestamp in the future delays the first refill to timestamp + period.
    function test_futureTimestampDelaysTheFirstRefill() public {
        _setAllowance(0.01 ether, CAP, REFILL, DAY, t0 + DAY);
        _assertSpent(0.01 ether);
        _assertStored(0, t0 + DAY);
        vm.warp(t0 + 2 * DAY - 1);
        _assertExceeded(1);
        vm.warp(t0 + 2 * DAY);
        _assertSpent(REFILL);
        _assertStored(0, t0 + 2 * DAY);
    }

    // ----- 8.3 failed and rejected executions -----

    function test_failedExecutionConsumesNothing() public {
        _assertFailedInside(0.01 ether);
        _assertStored(BAL, t0);
        _assertSpent(BAL); // nothing was lost
        _assertExceeded(1); // and nothing was credited
    }

    /// Review focus 5: a failure right after a refill moment stores the refill and the new
    /// timestamp, consumes nothing, and a spend in the same second gets the refill once.
    function test_failedExecutionAfterRefillMomentStoresTheAccrual() public {
        _assertSpent(BAL);
        vm.warp(t0 + DAY + 7);
        _assertFailedInside(0.01 ether);
        _assertStored(REFILL, t0 + DAY);
        _assertExceeded(uint256(REFILL) + 1);
        _assertSpent(REFILL);
        _assertExceeded(1);
    }

    function test_shouldRevertTrueRevertsEverything() public {
        _assertSpent(BAL);
        vm.warp(t0 + DAY);
        bytes memory rec = _storedFor(L_ALLOWANCE_KEY);
        State memory b = _state();
        bytes memory data = _swapCall(0.01 ether, 1 << 255).data;
        vm.prank(agent);
        (bool ok, bytes memory ret) = address(roles)
            .call(abi.encodeCall(IRoles.execTransactionWithRole, (L_ROUTER, 0, data, 0, L_ROLE_KEY, true)));
        assertFalse(ok);
        assertEq(ret, abi.encodeWithSignature("ModuleTransactionFailed()"));
        _assertUnchanged(b);
        assertEq(_storedFor(L_ALLOWANCE_KEY), rec, "not even the timestamp moved");
    }

    function test_rejectedCallStoresNothing() public {
        _assertSpent(BAL);
        vm.warp(t0 + DAY);
        _assertExceeded(uint256(REFILL) + 1); // asserts the whole record, timestamp included
        _assertStored(0, t0);
    }

    function test_failThenSucceedRepeated() public {
        uint256 before = _state().safeWeth;
        for (uint256 i = 0; i < 10; i++) {
            _assertFailedInside(0.003 ether);
            _assertSpent(0.003 ether);
        }
        assertEq(before - _state().safeWeth, BAL, "ten successes of 0.003");
        _assertStored(0, t0);
        _assertExceeded(1);
    }

    /// Review focus 3, observed and pinned: a zero amount is allowed by Roles whatever the
    /// allowance and fails in the pool. It uses the allowance with zero consumption, so it stores
    /// the refills like any other allowed call. It moves nothing.
    function test_zeroAmountAtRefillMomentIsObserved() public {
        _assertSpent(BAL);
        vm.warp(t0 + DAY);
        State memory b = _state();
        assertEq(_spend(0), FAILED, "zero amount: allowed, fails downstream");
        _assertStored(REFILL, t0 + DAY);
        State memory a = _state();
        a.rolesAllowance = b.rolesAllowance;
        assertEq(keccak256(abi.encode(a)), keccak256(abi.encode(b)), "nothing moved");
        _assertExceeded(uint256(REFILL) + 1);
        _assertSpent(REFILL);
    }

    /// Review focus 1, observed and pinned: with a refill amount so large that refill x elapsed
    /// intervals does not fit in 128 bits, every call that uses the allowance reverts with an
    /// arithmetic panic. The agent is locked out until the owner sets the allowance again; no
    /// WETH moves. A denial, not extra spending. It is not an AllowanceExceeded rejection.
    function test_refillOverflowIsObserved() public {
        _setAllowance(0, 0, type(uint128).max, 1, 0);
        _assertExceeded(1); // before the first refill moment: an ordinary rejection
        vm.warp(t0 + 1);
        _assertSpent(0.01 ether); // one interval fits
        _setAllowance(0, 0, type(uint128).max, 1, 0);
        vm.warp(_now() + 2);
        State memory b = _state();
        bytes memory rec = _storedFor(L_ALLOWANCE_KEY);
        RawResult memory r = _exec(_swapCall(0.01 ether, 1));
        assertFalse(r.success, "outer call reverts");
        assertEq(r.data, abi.encodeWithSignature("Panic(uint256)", uint256(0x11)), "arithmetic overflow panic");
        _assertUnchanged(b);
        assertEq(_storedFor(L_ALLOWANCE_KEY), rec);
        vm.warp(_now() + 1 days); // later, and with another amount: still locked out
        r = _exec(_swapCall(1e12, 1));
        assertEq(r.data, abi.encodeWithSignature("Panic(uint256)", uint256(0x11)), "still the panic");
        _assertUnchanged(b);
        _setAllowance(0.01 ether, 0, 0, 0, 0); // the owner can always replace the record
        _assertSpent(0.01 ether);
    }

    /// Review finding, observed and pinned: when `timestamp + period` does not fit in 64 bits,
    /// every call that uses the allowance reverts with an arithmetic panic, whatever the balance.
    /// A lock-out, not an AllowanceExceeded rejection; the owner can replace the record.
    function test_timestampPlusPeriodOverflowIsObserved() public {
        _setAllowance(BAL, 0, 0, type(uint64).max, 0); // a balance of 0.03 and an unusable period
        _assertPanicLockout(0.01 ether);
        _setAllowance(BAL, CAP, REFILL, DAY, type(uint64).max - 10); // a grid start at the end of time
        _assertPanicLockout(0.01 ether);
        _setAllowance(BAL, CAP, REFILL, DAY, 0);
        _assertSpent(BAL);
    }

    function _assertPanicLockout(uint256 amount) internal {
        State memory b = _state();
        bytes memory rec = _storedFor(L_ALLOWANCE_KEY);
        RawResult memory r = _exec(_swapCall(amount, 1));
        assertFalse(r.success, "outer call reverts");
        assertEq(r.data, abi.encodeWithSignature("Panic(uint256)", uint256(0x11)), "arithmetic overflow panic");
        _assertUnchanged(b);
        assertEq(_storedFor(L_ALLOWANCE_KEY), rec);
    }

    /// Review finding: Roles compares the 256-bit amount with the balance before narrowing it, so
    /// an amount whose low 128 bits are within the allowance is still rejected. Also the router's
    /// "contract balance" sentinel and the largest word.
    function test_amountsAbove128BitsAreRejected() public {
        _assertExceededUnfunded((1 << 128) + 0.01 ether);
        _assertExceededUnfunded((1 << 128));
        _assertExceededUnfunded(1 << 255);
        _assertExceededUnfunded(type(uint256).max);
        _assertSpent(BAL); // nothing was consumed
    }

    /// As _assertExceeded, without the funding precondition (no Safe holds 2**128 wei).
    function _assertExceededUnfunded(uint256 amountIn) internal {
        State memory b = _state();
        bytes memory rec = _storedFor(L_ALLOWANCE_KEY);
        assertEq(_spend(amountIn), REJECTED, "expected AllowanceExceeded");
        _assertUnchanged(b);
        assertEq(_storedFor(L_ALLOWANCE_KEY), rec, "allowance record changed by a rejected call");
    }

    /// The worked example of docs/presets/allowance-mechanics.md, row by row.
    function test_workedExample() public {
        _assertStored(BAL, t0);
        _assertSpent(0.03 ether);
        _assertStored(0, t0);
        vm.warp(t0 + DAY - 1);
        _assertExceeded(1e12);
        vm.warp(t0 + DAY);
        _assertExceeded(0.02 ether + 1); // effective 0.02
        _assertStored(0, t0); // stale
        vm.warp(t0 + 2 * DAY);
        _assertExceeded(0.04 ether + 1); // effective 0.04
        _assertStored(0, t0);
        vm.warp(t0 + 3 * DAY);
        _assertExceeded(0.05 ether + 1); // 0.06 cut at the cap
        _assertStored(0, t0);
        _assertSpent(0.05 ether); // one call, within one period
        _assertStored(0, t0 + 3 * DAY);
        _assertExceeded(1e12);
    }

    /// A zero amount is allowed by Roles also when nothing can be spent.
    function test_zeroAmountWithNothingToSpend() public {
        _assertSpent(BAL);
        State memory b = _state();
        bytes memory rec = _storedFor(L_ALLOWANCE_KEY);
        assertEq(_spend(0), FAILED, "zero amount: allowed, fails downstream");
        _assertUnchanged(b);
        assertEq(_storedFor(L_ALLOWANCE_KEY), rec);
    }
}
