// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice #8.1 Reference model of a Roles allowance, written from the rules in
/// docs/specs/08-allowance-fuzz.md and deliberately NOT in the shape of the Roles code. Roles
/// accounts lazily (elapsed intervals times refill, when a call uses the allowance). This model
/// is eager: time is a grid of refill moments, and each moment is applied one at a time.
///
///   - Refill moments are `first moment + k * period` for k = 1, 2, ... (none when period is 0).
///   - At each moment: if the balance is below the cap, it becomes min(balance + refill, cap).
///     A balance at or above the cap is left alone.
///   - A spend that Roles allows and that executes subtracts its amount at once.
///   - Nothing else changes the balance. An owner call replaces everything.
///
/// Two predictions come out of it and are asserted separately by the tests:
///   - `effective`: what can be spent at a given time.
///   - `stored`: what roles.allowances(key) shows, which is the effective balance and the latest
///     refill moment as of the last call that used the allowance and was not reverted.
///
/// Domain: the model widens its arithmetic and never reverts. Roles uses checked uint64 and
/// uint128 arithmetic and reverts with Panic(0x11) when `timestamp + period` does not fit in 64
/// bits or `refill x elapsed periods` does not fit in 128 bits (both pinned in
/// AllowanceBoundariesTest). For such records the model's answer is wrong: the agent can spend
/// nothing. A reader of onchain data has to check for both before using this arithmetic.
library AllowanceModel {
    struct Model {
        uint128 refill;
        uint128 cap; // maxRefill, with 0 meaning "no cap" (type(uint128).max)
        uint64 period;
        uint64 moment; // the latest refill moment already applied (starts at the owner's timestamp)
        uint128 balance; // effective balance as of `moment`, less the spends since
        uint128 touchBalance; // stored record: balance ...
        uint64 touchMoment; // ... and timestamp
    }

    /// The owner's setAllowance, at time `nowTs`. Also the reset: nothing of the old record survives.
    function set(uint128 balance, uint128 maxRefill, uint128 refill, uint64 period, uint64 timestamp, uint64 nowTs)
        internal
        pure
        returns (Model memory m)
    {
        m.refill = refill;
        m.cap = maxRefill == 0 ? type(uint128).max : maxRefill;
        m.period = period;
        m.moment = timestamp == 0 ? nowTs : timestamp;
        m.balance = balance;
        m.touchBalance = balance;
        m.touchMoment = m.moment;
    }

    /// Applies every refill moment up to and including `nowTs`, one at a time.
    function advance(Model memory m, uint64 nowTs) internal pure returns (Model memory) {
        if (m.period == 0) return m;
        while (uint256(m.moment) + m.period <= nowTs) {
            m.moment += m.period;
            if (m.balance < m.cap) {
                uint256 raised = uint256(m.balance) + m.refill;
                m.balance = raised < m.cap ? uint128(raised) : m.cap;
            }
        }
        return m;
    }

    function effective(Model memory m, uint64 nowTs) internal pure returns (uint128) {
        return advance(copy(m), nowTs).balance;
    }

    /// A spend of `amount` at `nowTs` that executes. Not allowed (and nothing changes, not even
    /// the stored record) when the amount is above the effective balance.
    function spend(Model memory m, uint64 nowTs, uint256 amount) internal pure returns (Model memory, bool allowed) {
        if (amount > effective(m, nowTs)) return (m, false);
        m = advance(m, nowTs);
        m.balance -= uint128(amount);
        m.touchBalance = m.balance;
        m.touchMoment = m.moment;
        return (m, true);
    }

    /// A call Roles allowed whose execution failed, sent with shouldRevert = false: the balance
    /// is not reduced; the stored record catches up with the refill moments.
    function fail(Model memory m, uint64 nowTs) internal pure returns (Model memory) {
        m = advance(m, nowTs);
        m.touchBalance = m.balance;
        m.touchMoment = m.moment;
        return m;
    }

    function stored(Model memory m) internal pure returns (uint128 balance, uint64 timestamp) {
        return (m.touchBalance, m.touchMoment);
    }

    function copy(Model memory m) internal pure returns (Model memory c) {
        c = Model(m.refill, m.cap, m.period, m.moment, m.balance, m.touchBalance, m.touchMoment);
    }
}
