// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AllowanceBase} from "./utils/AllowanceBase.sol";
import {IRoles, Status} from "../src/interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../src/interfaces/IPermit2.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";
import {RawResult} from "../src/sim/Classifier.sol";

/// @notice #8.5 Cross-role isolation (item 15 of the Phase 1 security-gate checklist). One agent
/// holds two roles on one Roles module, each applied with the #7 owner calls:
///
///              role A (the demonstration role)      role B
///   path       WETH, fee 500, USDC                  WETH, fee 3000, USDC
///   floor      1,000 USDC per WETH                  500 USDC per WETH (weaker)
///   allowance  key A, 0.05 WETH, one-off            key B, 0.03 WETH, one-off
///
/// Both roles spend the Safe's WETH through the same approvals, so nothing but the two Roles
/// allowances separates their spending. THIS IS A TEST CONFIGURATION, NOT A SUPPORTED ONE: an
/// agent with a second role violates precondition 3 of the preset. The tests show what Roles
/// enforces between roles; they add no trading functionality.
contract CrossRoleIsolationTest is AllowanceBase {
    bytes32 internal constant KEY_B = keccak256("bursar.test.role-b");
    bytes32 internal constant ALLOWANCE_B = keccak256("bursar.test.role-b.WETH");
    uint24 internal constant FEE_A = 500;
    uint24 internal constant FEE_B = 3000;
    uint256 internal constant FLOOR_A = 1_000e24;
    uint256 internal constant FLOOR_B = 500e24;
    uint128 internal constant BUDGET_A = 0.05 ether;
    uint128 internal constant BUDGET_B = 0.03 ether;

    uint256 internal erc20AfterSecondPreset;
    uint256 internal permit2AfterSecondPreset;

    function _paramsB() internal pure returns (U.Params memory p) {
        p = U.demoParams();
        p.roleKey = KEY_B;
        p.allowanceKey = ALLOWANCE_B;
        p.fee = FEE_B;
        p.floorX36 = FLOOR_B;
        p.budget = BUDGET_B;
    }

    /// Role A is applied by the fixture. The owner applies role B with the same six calls, which
    /// overwrite the Safe's two approvals with B's budget (recorded for X4); then funds and
    /// approvals are raised so the allowances are the only caps that bind.
    function _prepareState() internal override {
        U.OwnerCall[] memory calls = U.ownerCalls(_paramsB(), address(roles), agent, type(uint48).max);
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        erc20AfterSecondPreset = IERC20(L_WETH).allowance(address(safe), L_PERMIT2);
        (permit2AfterSecondPreset,,) = IPermit2(L_PERMIT2).allowance(address(safe), L_WETH, L_ROUTER);
        super._prepareState();
    }

    function _stateName() internal pure override returns (string memory) {
        return "two roles on one agent; Safe WETH and approvals raised to 100 WETH";
    }

    // ----- helpers -----

    struct Call {
        bytes32 roleKey;
        uint24 fee;
        uint256 hopFloor;
        uint256 amountIn;
    }

    function _viaA(uint256 amountIn) internal pure returns (Call memory) {
        return Call(L_ROLE_KEY, FEE_A, FLOOR_A, amountIn);
    }

    function _viaB(uint256 amountIn) internal pure returns (Call memory) {
        return Call(KEY_B, FEE_B, FLOOR_B, amountIn);
    }

    function _send(Call memory c) internal returns (RawResult memory r) {
        deadline = vm.getBlockTimestamp() + 600;
        Swap memory s = _positive();
        s.amountIn = c.amountIn;
        s.amountOutMin = 1;
        s.fee = c.fee;
        s.hopFloor = c.hopFloor;
        vm.prank(agent);
        (r.success, r.data) = address(roles)
            .call(
                abi.encodeCall(IRoles.execTransactionWithRoleReturnData, (L_ROUTER, 0, _encode(s), 0, c.roleKey, false))
            );
    }

    /// Both allowance records in full, so "unchanged" covers every field of both.
    function _records() internal view returns (bytes memory) {
        return abi.encode(_storedFor(L_ALLOWANCE_KEY), _storedFor(ALLOWANCE_B));
    }

    function _balanceOf(bytes32 key) internal view returns (uint128 balance) {
        (,,, balance,) = roles.allowances(key);
    }

    function _assertExecuted(Call memory c, uint256 floor) internal {
        State memory b = _state();
        RawResult memory r = _send(c);
        assertTrue(r.success, "Roles rejected the call");
        (bool inner,) = abi.decode(r.data, (bool, bytes));
        assertTrue(inner, "the swap failed downstream");
        State memory a = _state();
        assertEq(b.safeWeth - a.safeWeth, c.amountIn, "Safe WETH fell by the amount");
        assertGe((a.safeUsdc - b.safeUsdc) * 1e36, c.amountIn * floor, "output at or above the role's floor");
    }

    /// Rejected by Roles with exactly `expected`; no balance, approval or allowance record moved.
    function _assertRejected(Call memory c, bytes memory expected) internal {
        State memory b = _state();
        bytes memory rec = _records();
        RawResult memory r = _send(c);
        assertFalse(r.success, "outer call must revert");
        assertEq(r.data, expected, "revert data");
        _assertUnchanged(b);
        assertEq(_records(), rec, "an allowance record changed");
    }

    /// ConditionViolation with `status`; the second word is not pinned for parameter violations.
    function _assertRejectedWithStatus(Call memory c, Status status) internal {
        State memory b = _state();
        bytes memory rec = _records();
        RawResult memory r = _send(c);
        assertFalse(r.success, "outer call must revert");
        assertEq(bytes4(r.data), K.CONDITION_VIOLATION, "ConditionViolation");
        (uint8 got,) = abi.decode(_tail(r.data), (uint8, bytes32));
        assertEq(got, uint8(status), "Roles status");
        _assertUnchanged(b);
        assertEq(_records(), rec, "an allowance record changed");
    }

    function _tail(bytes memory d) internal pure returns (bytes memory t) {
        t = new bytes(d.length - 4);
        for (uint256 i = 0; i < t.length; i++) {
            t[i] = d[i + 4];
        }
    }

    // ----- fixture (execution condition X4) -----

    /// Applying a second preset on the same input token overwrites the Safe's approvals with the
    /// second budget: approvals belong to the Safe and the token, not to a role.
    function test_secondPresetOverwritesTheSharedApprovals() public view {
        assertEq(erc20AfterSecondPreset, BUDGET_B, "ERC-20 approval is B's budget, not A's or the sum");
        assertEq(permit2AfterSecondPreset, BUDGET_B, "Permit2 approval is B's budget");
    }

    function test_sharedResourcesCoverBothRoles() public view {
        State memory s = _state();
        uint256 both = uint256(BUDGET_A) + BUDGET_B;
        assertGe(s.safeWeth, both, "Safe WETH covers both budgets");
        assertGe(s.erc20ToPermit2, both, "ERC-20 approval covers both budgets");
        assertGe(s.permit2ToRouter, both, "Permit2 approval covers both budgets");
        (, uint48 expiry,) = IPermit2(L_PERMIT2).allowance(address(safe), L_WETH, L_ROUTER);
        assertGt(expiry, block.timestamp, "Permit2 approval not expired");
        assertEq(_balanceOf(L_ALLOWANCE_KEY), BUDGET_A);
        assertEq(_balanceOf(ALLOWANCE_B), BUDGET_B);
        assertTrue(L_ALLOWANCE_KEY != ALLOWANCE_B && L_ROLE_KEY != KEY_B);
    }

    // ----- the regression -----

    function test_positiveControlThroughEachRole() public {
        _assertExecuted(_viaA(0.01 ether), FLOOR_A);
        _assertExecuted(_viaB(0.01 ether), FLOOR_B);
    }

    /// The other role's path, with a floor that satisfies the role used, so only the path is wrong.
    function test_pathOfTheOtherRoleRejected() public {
        _assertRejectedWithStatus(Call(L_ROLE_KEY, FEE_B, FLOOR_A, 0.01 ether), Status.ParameterNotAllowed);
        _assertRejectedWithStatus(Call(KEY_B, FEE_A, FLOOR_B, 0.01 ether), Status.ParameterNotAllowed);
        _assertRejectedWithStatus(Call(KEY_B, FEE_A, FLOOR_A, 0.01 ether), Status.ParameterNotAllowed);
    }

    /// The correct path with a weaker floor, so only the floor is wrong.
    function test_weakerFloorWithCorrectPathRejected() public {
        _assertRejectedWithStatus(Call(L_ROLE_KEY, FEE_A, FLOOR_B, 0.01 ether), Status.ParameterLessThanAllowed);
        _assertRejectedWithStatus(Call(L_ROLE_KEY, FEE_A, FLOOR_A - 1, 0.01 ether), Status.ParameterLessThanAllowed);
        _assertRejectedWithStatus(Call(KEY_B, FEE_B, FLOOR_B - 1, 0.01 ether), Status.ParameterLessThanAllowed);
    }

    /// The floor is a minimum: the weaker role accepts the stronger role's floor.
    function test_strongerFloorAcceptedByTheWeakerRole() public {
        _assertExecuted(Call(KEY_B, FEE_B, FLOOR_A, 0.01 ether), FLOOR_A);
    }

    function test_spendingConsumesOnlyTheOwnAllowance() public {
        bytes memory recB = _storedFor(ALLOWANCE_B);
        _assertExecuted(_viaA(0.02 ether), FLOOR_A);
        assertEq(_balanceOf(L_ALLOWANCE_KEY), BUDGET_A - 0.02 ether);
        assertEq(_storedFor(ALLOWANCE_B), recB, "role B's record untouched by a spend through A");

        bytes memory recA = _storedFor(L_ALLOWANCE_KEY);
        _assertExecuted(_viaB(0.01 ether), FLOOR_B);
        assertEq(_balanceOf(ALLOWANCE_B), BUDGET_B - 0.01 ether);
        assertEq(_storedFor(L_ALLOWANCE_KEY), recA, "role A's record untouched by a spend through B");
    }

    function test_exhaustingRoleALeavesRoleB() public {
        _assertExecuted(_viaA(BUDGET_A), FLOOR_A);
        _assertRejected(_viaA(1), _exceededBytes(L_ALLOWANCE_KEY));
        // B's remaining allowance cannot be reached through A, with A's path or with B's. With
        // B's path both the amount and the path are wrong; Roles reports the amount (the earlier
        // condition), naming A's key. The path alone is test_pathOfTheOtherRoleRejected.
        _assertRejected(_viaA(VIABLE_MIN), _exceededBytes(L_ALLOWANCE_KEY));
        _assertRejected(Call(L_ROLE_KEY, FEE_B, FLOOR_B, VIABLE_MIN), _exceededBytes(L_ALLOWANCE_KEY));
        assertEq(_balanceOf(ALLOWANCE_B), BUDGET_B, "B still has all of its budget");
        _assertExecuted(_viaB(BUDGET_B), FLOOR_B);
        _assertRejected(_viaB(1), _exceededBytes(ALLOWANCE_B));
    }

    function test_exhaustingRoleBLeavesRoleA() public {
        _assertExecuted(_viaB(BUDGET_B), FLOOR_B);
        _assertRejected(_viaB(1), _exceededBytes(ALLOWANCE_B));
        _assertRejected(Call(KEY_B, FEE_A, FLOOR_A, VIABLE_MIN), _exceededBytes(ALLOWANCE_B));
        assertEq(_balanceOf(L_ALLOWANCE_KEY), BUDGET_A, "A still has all of its budget");
        _assertExecuted(_viaA(BUDGET_A), FLOOR_A);
        _assertRejected(_viaA(1), _exceededBytes(L_ALLOWANCE_KEY));
    }

    /// One wei over each budget names that role's own allowance key.
    function test_oneWeiOverEachBudget() public {
        _assertRejected(_viaA(uint256(BUDGET_A) + 1), _exceededBytes(L_ALLOWANCE_KEY));
        _assertRejected(_viaB(uint256(BUDGET_B) + 1), _exceededBytes(ALLOWANCE_B));
        // B's budget is the smaller one: an amount between the two passes through A only
        _assertRejected(_viaB(0.04 ether), _exceededBytes(ALLOWANCE_B));
        _assertExecuted(_viaA(0.04 ether), FLOOR_A);
    }

    function test_roleKeyTheAgentDoesNotHoldRejected() public {
        Call memory c = _viaA(0.01 ether);
        c.roleKey = keccak256("bursar.test.role-c");
        _assertRejected(c, abi.encodeWithSignature("NoMembership()"));
    }

    /// Interleaved spends through both roles: each role's total stays within its own budget,
    /// whatever the other has spent or has left.
    function testFuzz_crossRoleSequence(uint8[12] memory which, uint128[12] memory amounts) public {
        uint256[2] memory left = [uint256(BUDGET_A), uint256(BUDGET_B)];
        uint256[2] memory spent;
        uint256 startWeth = _state().safeWeth;
        for (uint256 i = 0; i < 12; i++) {
            uint256 r = which[i] % 2;
            uint256 amount = _bound(amounts[i], VIABLE_MIN, 0.04 ether);
            Call memory c = r == 0 ? _viaA(amount) : _viaB(amount);
            bytes32 ownKey = r == 0 ? L_ALLOWANCE_KEY : ALLOWANCE_B;
            bytes32 otherKey = r == 0 ? ALLOWANCE_B : L_ALLOWANCE_KEY;
            bytes memory otherRec = _storedFor(otherKey);
            if (amount > left[r]) {
                _assertRejected(c, _exceededBytes(ownKey));
            } else {
                _assertExecuted(c, r == 0 ? FLOOR_A : FLOOR_B);
                left[r] -= amount;
                spent[r] += amount;
            }
            assertEq(_balanceOf(ownKey), left[r], "own allowance");
            assertEq(_storedFor(otherKey), otherRec, "the other role's record changed");
        }
        // (spent[r] <= budget holds by construction of `left`; the checks are the rejections,
        // the executed amounts and the token total below)
        assertEq(startWeth - _state().safeWeth, spent[0] + spent[1], "Safe WETH and the two totals disagree");
    }
}
