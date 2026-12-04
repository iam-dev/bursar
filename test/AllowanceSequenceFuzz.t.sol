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
        uint256 exactSendsExecuted; // a step that sent exactly the effective allowance, and it executed
        uint256 exactProbesExecuted; // probe of exactly the effective allowance: executed
        uint256 exactProbesAllowedOnly; // probe accepted by Roles, failed downstream (outside the viable range)
        uint256 exactNotApplicable; // effective allowance was zero
        uint256 neverSpendable; // 1 when no step of the run had a viable effective allowance
        uint256 ownerSets;
    }

    struct Run {
        M.Model m;
        uint256 startWeth;
        uint256 totalSpent;
        // closed-form bound, restarted at each owner call
        uint256 segBalance;
        uint256 segCap; // maxRefill as the owner sent it, 0 read as "no cap"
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
        run.segCap = maxRefill == 0 ? type(uint256).max : maxRefill;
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

    /// A failed execution: no balance or approval changed, and a forced failure is attributed.
    function _assertNothingMoved(State memory b, bool forced, RawResult memory r, CallDesc memory c) internal view {
        if (forced) _assertTooLittleReceived(r, c);
        State memory a = _state();
        a.rolesAllowance = b.rolesAllowance; // the stored balance may catch up with refills (checked by the caller)
        assertEq(keccak256(abi.encode(a)), keccak256(abi.encode(b)), "a failed execution moved something");
    }

    /// Sends one swap of `amount` and holds the result to the model, the bound and the tokens.
    function _send(Run memory run, Tally memory t, uint256 amount, bool forceFailure) internal {
        uint64 nowTs = _now();
        uint256 eff = M.effective(run.m, nowTs);
        State memory b = _state();
        bytes memory rec = _storedFor(L_ALLOWANCE_KEY);
        CallDesc memory c = _swapCall(amount, forceFailure ? 1 << 255 : 1);
        (uint8 outcome, RawResult memory r) = _outcome(c);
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
                // model-free: one swap never moves more than the larger of the cap and the balance the owner set
                assertLe(
                    amount,
                    run.segCap > run.segBalance ? run.segCap : run.segBalance,
                    "one swap above cap and set balance"
                );
                if (amount == eff) t.exactSendsExecuted++;
                bool ok;
                (run.m, ok) = M.spend(run.m, nowTs, amount);
                assertTrue(ok);
                t.executed++;
            } else {
                assertEq(moved, 0, "a failed execution moved WETH");
                assertTrue(forceFailure || !_viable(amount), "an allowed swap in the viable range failed downstream");
                _assertNothingMoved(b, forceFailure, r, c);
                run.m = M.fail(run.m, nowTs);
                if (forceFailure) t.forcedFailures++;
                else t.allowedNotExecuted++;
            }
        }
        run.totalSpent += moved;
        run.segSpent += moved;

        _afterStep(run);
    }

    /// The three agreements after a step.
    function _afterStep(Run memory run) internal view {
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
            if (outcome == EXECUTED) t.exactProbesExecuted++;
            else t.exactProbesAllowedOnly++;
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

    /// Fuzzed integers are biased towards small values, and `_bound` leaves an in-range value as
    /// it is, so bounding them directly gives mostly dust. One input in eight is bounded directly
    /// (dust and other small values stay sampled); the rest are spread over the range by a hash.
    function _spread(uint256 raw, uint256 lo, uint256 hi) internal pure returns (uint256) {
        uint256 h = uint256(keccak256(abi.encode(raw, lo, hi)));
        return h % 8 == 0 ? _bound(raw, lo, hi) : _bound(h >> 8, lo, hi);
    }

    /// An amount above the effective allowance: mostly below 2**128, and one in four of the
    /// values that a truncation to 128 bits would turn into an allowed amount, the router's
    /// "contract balance" sentinel, or the largest word.
    function _farAbove(uint256 raw, uint256 eff) internal pure returns (uint256) {
        uint256 h = uint256(keccak256(abi.encode(raw, eff)));
        if (h % 4 != 0) return _spread(raw, eff + 1, type(uint128).max);
        uint256 pick = (h >> 8) % 3;
        if (pick == 0) return (1 << 128) + _bound(h >> 16, 0, eff);
        return pick == 1 ? 1 << 255 : type(uint256).max;
    }

    function _step(Run memory run, Tally memory t, uint8 kind, uint128 raw, uint32 warp, uint256 kinds) internal {
        _warp(run, warp);
        uint256 eff = M.effective(run.m, _now());
        uint256 k = kind % kinds;
        if (k == 5) {
            _ownerSet(
                run,
                t,
                uint128(_spread(raw, 0, 0.05 ether)),
                raw % 3 == 0 ? 0 : uint128(_spread(uint256(raw) + 1, 1, 0.1 ether)),
                uint128(_spread(uint256(raw) + 2, 0, 0.02 ether)),
                raw % 4 == 0 ? 0 : uint64(_spread(uint256(raw) + 3, 60, 1 days))
            );
            return;
        }
        bool room = eff >= VIABLE_MIN;
        if (room) t.neverSpendable = 0;
        uint256 top = eff < VIABLE_MAX ? eff : VIABLE_MAX;
        if (k == 0 && room) {
            _send(run, t, _spread(raw, VIABLE_MIN, top), false); // within
        } else if (k == 1 && eff > 0) {
            _send(run, t, eff, false); // exactly the effective allowance, never clamped
        } else if (k == 3) {
            _send(run, t, _farAbove(raw, eff), false); // far above
        } else if (k == 4 && room) {
            _send(run, t, _spread(raw, VIABLE_MIN, top), true); // allowed, forced to fail downstream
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
            uint128(_spread(balance0, 0, 0.05 ether)),
            maxRefill % 3 == 0 ? 0 : uint128(_spread(maxRefill, 1, 0.1 ether)),
            uint128(_spread(refill, 0, 0.02 ether)),
            period % 4 == 0 ? 0 : uint64(_spread(period, 60, 1 days))
        );
        t.ownerSets = 0;
        t.neverSpendable = 1;
    }

    /// Logs the tallies. Forge does not print the logs of passing fuzz runs, so when the
    /// environment variable ALLOWANCE_TALLY_FILE names a file (under sim-out/), one line per run
    /// is appended to it; docs/spikes/08-testrun.txt carries the totals of the recorded run.
    function _log(string memory name, Tally memory t, uint256 spent) internal {
        string memory file = vm.envOr("ALLOWANCE_TALLY_FILE", string(""));
        if (bytes(file).length != 0) {
            uint256[11] memory v = [
                t.rejected,
                t.executed,
                t.forcedFailures,
                t.allowedNotExecuted,
                t.exactSendsExecuted,
                t.exactProbesExecuted,
                t.exactProbesAllowedOnly,
                t.exactNotApplicable,
                t.ownerSets,
                t.neverSpendable,
                spent
            ];
            string memory line = name;
            for (uint256 i = 0; i < v.length; i++) {
                line = string.concat(line, ",", vm.toString(v[i]));
            }
            vm.writeLine(file, line);
        }
        _log(t);
    }

    function _log(Tally memory t) internal {
        emit log_named_uint("rejected by Roles (AllowanceExceeded)", t.rejected);
        emit log_named_uint("allowed and executed", t.executed);
        emit log_named_uint("allowed, forced downstream failure", t.forcedFailures);
        emit log_named_uint("allowed, outside the viable range, failed downstream", t.allowedNotExecuted);
        emit log_named_uint("steps sending exactly the effective allowance, executed", t.exactSendsExecuted);
        emit log_named_uint("exact-boundary probes, executed", t.exactProbesExecuted);
        emit log_named_uint("exact-boundary probes, accepted by Roles and failed downstream", t.exactProbesAllowedOnly);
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
        _log("noOwner", t, run.totalSpent);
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
        _ownerSet(run, t, uint128(_spread(amounts[0], VIABLE_MIN, 0.05 ether)), 0, run.m.refill, run.m.period);
        _send(run, t, _spread(amounts[1], VIABLE_MIN, M.effective(run.m, _now())), false);
        assertEq(t.executed, 1, "the constructed spend executed");
        t.neverSpendable = 0;
        for (uint256 i = 2; i < STEPS; i++) {
            _step(run, t, kinds[i], amounts[i], warps[i], 6);
            if (i % 3 == 2) _probe(run, t);
        }
        _log("ownerRefills", t, run.totalSpent);
    }

    /// Sixty scripted steps over thirty days: every kind of step in a fixed rotation, a warp of
    /// twelve hours before each, one owner reset in the middle. Asserts minimum counts for each
    /// outcome, so the checks above are not satisfied by an empty sequence.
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
            _step(run, t, rotation[i % 10], raw, 5, 5); // warp value 5: five more seconds, no edge landing
            if (i % 3 == 2) _probe(run, t);
        }
        _log(t);
        emit log_named_uint("WETH spent over thirty days (wei)", run.totalSpent);
        assertEq(t.ownerSets, 1);
        assertGe(t.executed, 15, "executed swaps");
        assertGe(t.rejected, 15, "rejections");
        assertGe(t.forcedFailures, 5, "forced failures");
        assertGe(t.exactProbesExecuted, 10, "exact probes that executed");
        assertGe(t.exactSendsExecuted, 3, "steps that sent exactly the effective allowance and executed");
        assertGe(t.exactNotApplicable, 1, "an exact boundary with nothing to spend (step or probe)");
        assertEq(t.allowedNotExecuted, 0, "every amount was in the viable range: no unforced downstream failure");
        assertEq(t.exactProbesAllowedOnly, 0, "every exact probe was in the viable range");
        assertGt(run.totalSpent, 0.05 ether, "lifetime spending above the cap of either configuration");
    }
}
