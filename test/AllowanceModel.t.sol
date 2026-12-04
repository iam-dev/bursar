// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {AllowanceModel as M} from "./utils/AllowanceModel.sol";

/// @notice #8.1 The reference model against numbers worked out by hand. No fork.
contract AllowanceModelTest is Test {
    uint64 internal constant T0 = 1_000_000;

    function _m(uint128 balance, uint128 maxRefill, uint128 refill, uint64 period)
        internal
        pure
        returns (M.Model memory)
    {
        return M.set(balance, maxRefill, refill, period, T0, T0);
    }

    function _assertStored(M.Model memory m, uint128 balance, uint64 timestamp) internal pure {
        (uint128 b, uint64 t) = M.stored(m);
        assertEq(b, balance, "stored balance");
        assertEq(t, timestamp, "stored timestamp");
    }

    function test_model_set_normalises() public pure {
        M.Model memory m = M.set(7, 0, 3, 100, 0, 555);
        assertEq(m.cap, type(uint128).max, "maxRefill 0 is no cap");
        assertEq(m.moment, 555, "timestamp 0 is now");
        _assertStored(m, 7, 555);
        m = M.set(7, 9, 3, 100, 400, 555);
        assertEq(m.cap, 9);
        assertEq(m.moment, 400);
    }

    function test_model_periodZeroNeverRefills() public pure {
        M.Model memory m = _m(5, 0, 10, 0);
        assertEq(M.effective(m, T0), 5);
        assertEq(M.effective(m, T0 + 365 days), 5);
        assertEq(M.effective(m, type(uint64).max), 5);
    }

    function test_model_refillZeroNeverRefills() public pure {
        M.Model memory m = _m(5, 0, 0, 100);
        assertEq(M.effective(m, T0 + 100_000), 5, "a period without a refill amount adds nothing");
    }

    function test_model_beforeFirstGridMoment() public pure {
        assertEq(M.effective(_m(1, 0, 10, 100), T0 + 99), 1);
    }

    function test_model_atFirstGridMoment() public pure {
        M.Model memory m = _m(1, 0, 10, 100);
        assertEq(M.effective(m, T0 + 100), 11);
        assertEq(M.effective(m, T0 + 101), 11, "one second later: the same");
    }

    function test_model_threeMomentsAndRemainder() public pure {
        M.Model memory m = _m(1, 0, 10, 100);
        assertEq(M.effective(m, T0 + 350), 31);
        m = M.advance(m, T0 + 350);
        assertEq(m.moment, T0 + 300, "the grid does not move to the time of the call");
    }

    function test_model_capStopsRefills() public pure {
        M.Model memory m = _m(1, 25, 10, 100);
        assertEq(M.effective(m, T0 + 200), 21);
        assertEq(M.effective(m, T0 + 300), 25, "1 + 30 is cut at the cap");
        assertEq(M.effective(m, T0 + 10_000), 25);
    }

    function test_model_aboveCapUntouched() public pure {
        M.Model memory m = _m(40, 25, 10, 100);
        assertEq(M.effective(m, T0 + 1_000), 40, "neither refilled nor cut down to the cap");
    }

    function test_model_storedIsStaleUntilTouched() public pure {
        M.Model memory m = _m(1, 0, 10, 100);
        assertEq(M.effective(m, T0 + 250), 21, "effective has grown");
        _assertStored(m, 1, T0); // nothing used the allowance: the record is the old one

        bool ok;
        (m, ok) = M.spend(m, T0 + 250, 6);
        assertTrue(ok);
        _assertStored(m, 15, T0 + 200);
        assertEq(M.effective(m, T0 + 299), 15);
        assertEq(M.effective(m, T0 + 300), 25);

        m = M.fail(m, T0 + 420);
        _assertStored(m, 35, T0 + 400); // a failed execution stores the refills and consumes nothing
    }

    function test_model_spendAboveEffectiveChangesNothing() public pure {
        M.Model memory m = _m(1, 0, 10, 100);
        bool ok;
        (m, ok) = M.spend(m, T0 + 100, 12);
        assertFalse(ok);
        _assertStored(m, 1, T0);
        (m, ok) = M.spend(m, T0 + 100, 11);
        assertTrue(ok, "exactly the effective balance");
        _assertStored(m, 0, T0 + 100);
    }

    function test_model_resetReplacesEverything() public pure {
        M.Model memory m = _m(30, 50, 20, 100);
        bool ok;
        (m, ok) = M.spend(m, T0 + 10, 10);
        assertTrue(ok);
        m = M.set(20, 0, 5, 1_000, 0, T0 + 60); // owner reset
        assertEq(M.effective(m, T0 + 60), 20, "20, not 20 + the 20 left before");
        assertEq(M.effective(m, T0 + 1_059), 20, "the old grid is gone");
        assertEq(M.effective(m, T0 + 1_060), 25);
    }

    function test_model_pastTimestampGrantsElapsedMoments() public pure {
        M.Model memory m = M.set(0, 0, 10, 100, T0 - 250, T0);
        assertEq(M.effective(m, T0), 20);
    }
}
