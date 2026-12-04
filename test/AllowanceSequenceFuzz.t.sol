// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AllowanceBase} from "./utils/AllowanceBase.sol";
import {AllowanceModel as M} from "./utils/AllowanceModel.sol";
import {RawResult, CallDesc} from "../src/sim/Classifier.sol";

/// @notice #8.4 Sequences of spends, forced failures, time warps and owner resets against the
/// deployed Roles. After every step three things must agree:
///   1. the reference model (test/utils/AllowanceModel.sol): which calls Roles allows, and what
///      allowances(key) shows afterwards;
///   2. a closed-form bound that uses none of the model's step logic: since the owner last set
///      the allowance, spending is at most `balance set + refill x whole periods elapsed`;
///   3. the tokens: the Safe's WETH falls by exactly the amounts of the executed swaps.
/// Outcomes are kept apart as in AllowanceBase (rejected / executed / allowed but failed). Inside
/// the viable range (1e12 wei to 1 WETH, covered by the Safe's funds) an allowed swap must
/// execute. Exact-boundary probes use the exact amount; outside the viable range they assert
/// Roles acceptance only, and an effective allowance of zero has no exact probe.
/// Evidence over sampled sequences, not a proof.
contract AllowanceSequenceFuzzTest is AllowanceBase {
    uint256 internal constant STEPS = 12;

    struct Tally {
        uint256 rejected;
        uint256 executed;
        uint256 forcedFailures;
        uint256 allowedNotExecuted; // allowed by Roles, outside the viable range, failed downstream
        uint256 exactProbes;
        uint256 exactNotApplicable; // effective allowance was zero
        uint256 ownerSets;
    }

    struct Run {
        M.Model m;
        uint256 startWeth;
        uint256 totalSpent;
        // closed-form bound, restarted at each owner call
        uint256 segBalance;
        uint256 segRefill;
        uint64 segPeriod;
        uint64 segStart;
        uint256 segSpent;
    }

    // ----- one step -----

    function _ownerSet(
        Run memory run,
        Tally memory t,
        uint128 balance,
        uint128 maxRefill,
        uint128 refill,
        uint64 period
    ) internal {
        _checkBound(run); // close the segment that ends here
        _setAllowance(balance, maxRefill, refill, period, 0);
        run.m = M.set(balance, maxRefill, refill, period, 0, _now());
        run.segBalance = balance; // the new balance only: what was left before is gone, not added
        run.segRefill = refill;
        run.segPeriod = period;
        run.segStart = _now();
        run.segSpent = 0;
        t.ownerSets++;
    }

    /// Bound 2: no model involved.
    function _checkBound(Run memory run) internal view {
        uint256 bound_ = run.segBalance;
        if (run.segPeriod != 0) bound_ += run.segRefill * ((_now() - run.segStart) / run.segPeriod);
        assertLe(run.segSpent, bound_, "spent more than balance + refill x elapsed periods");
    }

    function _viable(uint256 amount) internal view returns (bool) {
        return amount >= VIABLE_MIN && amount <= VIABLE_MAX && amount <= _state().safeWeth;
    }

    /// Sends one swap of `amount` and holds the result to the model, the bound and the tokens.
    function _send(Run memory run, Tally memory t, uint256 amount, bool forceFailure) internal {
        uint64 nowTs = _now();
        uint256 eff = M.effective(run.m, nowTs);
        State memory b = _state();
        bytes memory rec = _storedFor(L_ALLOWANCE_KEY);
        (uint8 outcome,) = _outcome(_swapCall(amount, forceFailure ? 1 << 255 : 1));
        uint256 moved = b.safeWeth - _state().safeWeth;

        if (amount > eff) {
            assertEq(outcome, REJECTED, "Roles allowed more than the effective allowance");
            _assertUnchanged(b);
            assertEq(_storedFor(L_ALLOWANCE_KEY), rec, "a rejected call changed the record");
            t.rejected++;
        } else {
            assertTrue(outcome != REJECTED, "Roles rejected an amount within the effective allowance");
            if (outcome == EXECUTED) {
                assertFalse(forceFailure, "a forced failure executed");
                assertEq(moved, amount, "an executed swap moved a different amount");
                bool ok;
                (run.m, ok) = M.spend(run.m, nowTs, amount);
                assertTrue(ok);
                t.executed++;
            } else {
                assertEq(moved, 0, "a failed execution moved WETH");
                assertTrue(forceFailure || !_viable(amount), "an allowed swap in the viable range failed downstream");
                run.m = M.fail(run.m, nowTs);
                if (forceFailure) t.forcedFailures++;
                else t.allowedNotExecuted++;
            }
        }
        run.totalSpent += moved;
        run.segSpent += moved;

        // 1. the stored record is what the model says
        (uint128 sb, uint64 st) = M.stored(run.m);
        assertEq(
            _storedFor(L_ALLOWANCE_KEY), abi.encode(run.m.refill, run.m.cap, run.m.period, sb, st), "stored record"
        );
        // 2. the closed-form bound
        _checkBound(run);
        // 3. the tokens
        assertEq(run.startWeth - _state().safeWeth, run.totalSpent, "Safe WETH and the executed amounts disagree");
    }

    /// Probes the effective allowance from the outside and puts the state back: the exact amount
    /// is not rejected, one wei more is. No exact probe when the effective allowance is zero.
    function _probe(Run memory run, Tally memory t) internal {
        uint256 eff = M.effective(run.m, _now());
        uint256 id = vm.snapshotState();
        if (eff == 0) {
            t.exactNotApplicable++;
        } else {
            (uint8 outcome,) = _outcome(_swapCall(eff, 1));
            assertTrue(outcome != REJECTED, "exactly the effective allowance was rejected");
            if (_viable(eff)) assertEq(outcome, EXECUTED, "exact probe in the viable range did not execute");
            t.exactProbes++;
            vm.revertToState(id);
            id = vm.snapshotState();
        }
        (uint8 over,) = _outcome(_swapCall(eff + 1, 1));
        assertEq(over, REJECTED, "one wei above the effective allowance was not rejected");
        vm.revertToState(id);
    }

    function _warp(Run memory run, uint32 raw) internal {
        uint64 nowTs = _now();
        uint64 target = nowTs + raw % (3 days + 1);
        if (run.m.period != 0 && raw % 4 == 0) {
            // land exactly on the next refill moment, or one second before it
            uint64 next = M.advance(M.copy(run.m), nowTs).moment + run.m.period;
            uint64 edge = raw % 8 == 0 ? next - 1 : next;
            if (edge >= nowTs) target = edge;
        }
        vm.warp(target);
        run.m = M.advance(run.m, target); // eager: the record is untouched, only the model's clock moves
    }

    function _step(Run memory run, Tally memory t, uint8 kind, uint128 raw, uint32 warp, uint256 kinds) internal {
        _warp(run, warp);
        uint256 eff = M.effective(run.m, _now());
        uint256 k = kind % kinds;
        if (k == 5) {
            _ownerSet(
                run,
                t,
                uint128(_bound(raw, 0, 0.05 ether)),
                raw % 3 == 0 ? 0 : uint128(_bound(uint256(raw) >> 8, 1, 0.1 ether)),
                uint128(_bound(uint256(raw) >> 16, 0, 0.02 ether)),
                raw % 4 == 0 ? 0 : uint64(_bound(uint256(raw) >> 24, 60, 1 days))
            );
            return;
        }
        bool room = eff >= VIABLE_MIN;
        uint256 top = eff < VIABLE_MAX ? eff : VIABLE_MAX;
        if (k == 0 && room) {
            _send(run, t, _bound(raw, VIABLE_MIN, top), false); // within
        } else if (k == 1 && eff > 0) {
            _send(run, t, eff, false); // exactly the effective allowance, never clamped
        } else if (k == 3) {
            _send(run, t, _bound(raw, eff + 1, type(uint256).max), false); // far above
        } else if (k == 4 && room) {
            _send(run, t, _bound(raw, VIABLE_MIN, top), true); // allowed, forced to fail downstream
        } else {
            if (k == 1) t.exactNotApplicable++;
            _send(run, t, eff + 1, false); // one wei over
        }
    }

    function _start(uint128 balance0, uint128 refill, uint128 maxRefill, uint64 period)
        internal
        returns (Run memory run, Tally memory t)
    {
        run.startWeth = _state().safeWeth;
        _ownerSet(
            run,
            t,
            uint128(_bound(balance0, 0, 0.05 ether)),
            maxRefill % 3 == 0 ? 0 : uint128(_bound(maxRefill, 1, 0.1 ether)),
            uint128(_bound(refill, 0, 0.02 ether)),
            period % 4 == 0 ? 0 : uint64(_bound(period, 60, 1 days))
        );
        t.ownerSets = 0;
    }

    function _log(Tally memory t) internal {
        emit log_named_uint("rejected by Roles (AllowanceExceeded)", t.rejected);
        emit log_named_uint("allowed and executed", t.executed);
        emit log_named_uint("allowed, forced downstream failure", t.forcedFailures);
        emit log_named_uint("allowed, outside the viable range, failed downstream", t.allowedNotExecuted);
        emit log_named_uint("exact-boundary probes", t.exactProbes);
        emit log_named_uint("exact boundary not applicable (effective allowance zero)", t.exactNotApplicable);
        emit log_named_uint("owner resets", t.ownerSets);
    }

    // ----- the tests -----

    /// Twelve steps on one allowance configuration, no owner action after the start. Sequences in
    /// which everything is rejected are kept: they are evidence too.
    function testFuzz_sequenceNeverExceedsCredit(
        uint128 balance0,
        uint128 refill,
        uint128 maxRefill,
        uint64 period,
        uint8[12] memory kinds,
        uint128[12] memory amounts,
        uint32[12] memory warps
    ) public {
        (Run memory run, Tally memory t) = _start(balance0, refill, maxRefill, period);
        for (uint256 i = 0; i < STEPS; i++) {
            _step(run, t, kinds[i], amounts[i], warps[i], 5);
            if (i % 3 == 2) _probe(run, t);
        }
        _log(t);
    }

    /// The same with owner resets among the steps. Constructed so that spending is exercised in
    /// every run: the first step is an owner reset to a spendable balance, the second a spend
    /// within it.
    function testFuzz_sequenceWithOwnerRefills(
        uint128 balance0,
        uint128 refill,
        uint128 maxRefill,
        uint64 period,
        uint8[12] memory kinds,
        uint128[12] memory amounts,
        uint32[12] memory warps
    ) public {
        (Run memory run, Tally memory t) = _start(balance0, refill, maxRefill, period);
        _ownerSet(run, t, uint128(_bound(amounts[0], VIABLE_MIN, 0.05 ether)), 0, run.m.refill, run.m.period);
        _send(run, t, _bound(amounts[1], VIABLE_MIN, M.effective(run.m, _now())), false);
        assertEq(t.executed, 1, "the constructed spend executed");
        for (uint256 i = 2; i < STEPS; i++) {
            _step(run, t, kinds[i], amounts[i], warps[i], 6);
            if (i % 3 == 2) _probe(run, t);
        }
        _log(t);
    }

    /// Sixty scripted steps over thirty days: every kind of step in a fixed rotation, a warp of
    /// twelve hours before each, one owner reset in the middle. Asserts that every outcome
    /// occurred, so the checks above are not satisfied by an empty sequence.
    function test_scriptedSixtyStepSequence() public {
        Run memory run;
        Tally memory t;
        run.startWeth = _state().safeWeth;
        _ownerSet(run, t, 0.03 ether, 0.05 ether, 0.02 ether, 1 days);
        t.ownerSets = 0;
        uint8[10] memory rotation = [0, 2, 4, 0, 1, 3, 0, 4, 2, 1];
        for (uint256 i = 0; i < 60; i++) {
            vm.warp(_now() + 12 hours);
            run.m = M.advance(run.m, _now());
            if (i == 30) {
                _ownerSet(run, t, 0.01 ether, 0.04 ether, 0.015 ether, 2 days);
                continue;
            }
            uint128 raw = uint128(uint256(keccak256(abi.encode("bursar.8.4", i))));
            _step(run, t, rotation[i % 10], raw, 4 * 1 + 1, 5); // warp value 5: one more second, no edge
            if (i % 3 == 2) _probe(run, t);
        }
        _log(t);
        emit log_named_uint("WETH spent over thirty days (wei)", run.totalSpent);
        assertEq(t.ownerSets, 1);
        assertGe(t.executed, 15, "executed swaps");
        assertGe(t.rejected, 15, "rejections");
        assertGe(t.forcedFailures, 5, "forced failures");
        assertGe(t.exactProbes, 10, "exact probes");
        assertGt(run.totalSpent, 0.05 ether, "lifetime spending above the cap of either configuration");
    }
}
