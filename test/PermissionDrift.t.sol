// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {SafeRolesFixture} from "./utils/SafeRolesFixture.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {IPermit2, IERC20} from "../src/interfaces/IPermit2.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";
import {RaiseAllowance} from "../src/presets/RaiseAllowance.sol";

interface IWETH {
    function deposit() external payable;
}

/// #15.1 Permission drift on the pinned fork: the owner raises the preset's allowance from
/// 0.05 WETH to 0.10 WETH through the Safe. The owner transaction is checked itself (Safe
/// ExecutionSuccess, one decoded SetAllowance, the record read back), the allowance stays one-off,
/// and the allowance balance is the only permission-policy change (spec 15, A2 and A5/F1): the
/// membership, the stored condition tree, both owner-held approvals and the Safe's WETH are equal
/// before and after. The allowance record's timestamp is not compared (F1).
contract PermissionDriftTest is SafeRolesFixture {
    uint256 internal constant SAFE_WETH = 0.05 ether;
    uint128 internal constant RAISED = 0.1 ether;
    bytes32 internal constant SET_ALLOWANCE = keccak256("SetAllowance(bytes32,uint128,uint128,uint128,uint64,uint64)");
    bytes32 internal constant EXECUTION_SUCCESS = keccak256("ExecutionSuccess(bytes32,uint256)");
    bytes32 internal constant EXECUTION_FAILURE = keccak256("ExecutionFailure(bytes32,uint256)");

    U.Params internal p;

    function setUp() public override {
        super.setUp();
        p = U.demoParams();
        _applyPreset(p, uint48(block.timestamp + 30 days));
        vm.deal(address(this), SAFE_WETH);
        IWETH(A.WETH).deposit{value: SAFE_WETH}();
        IERC20(A.WETH).transfer(address(safe), SAFE_WETH);
    }

    /// Roles storage (literals.json, checked in InspectorLiterals.t.sol): roles mapping at slot 4;
    /// Role.members at offset 0, Role.scopeConfig at offset 2.
    function _roleBase() internal view returns (uint256) {
        return uint256(keccak256(abi.encode(p.roleKey, uint256(4))));
    }

    function _memberWord() internal view returns (bytes32) {
        return vm.load(address(roles), keccak256(abi.encode(agent, _roleBase() + 0)));
    }

    function _scopeWord() internal view returns (bytes32) {
        bytes32 key = bytes32(abi.encodePacked(bytes20(U.ROUTER), U.EXECUTE_SELECTOR));
        return vm.load(address(roles), keccak256(abi.encode(key, _roleBase() + 2)));
    }

    /// Everything F1 says is not a permission-policy change and must stay.
    function _policyOtherThanAllowance() internal view returns (bytes memory) {
        bytes32 scope = _scopeWord();
        (uint160 p2amount, uint48 p2expiry, uint48 p2nonce) =
            IPermit2(A.PERMIT2).allowance(address(safe), A.WETH, U.ROUTER);
        return abi.encode(
            _memberWord(),
            roles.isModuleEnabled(agent),
            scope,
            keccak256(address(uint160(uint256(scope))).code),
            abi.encode(p2amount, p2expiry, p2nonce),
            IERC20(A.WETH).allowance(address(safe), A.PERMIT2),
            IERC20(A.WETH).balanceOf(address(safe))
        );
    }

    function _raise() internal returns (Vm.Log[] memory logs) {
        U.OwnerCall memory c = RaiseAllowance.call(address(roles), p.allowanceKey, RAISED);
        vm.recordLogs();
        _safeCall(c.to, c.data);
        logs = vm.getRecordedLogs();
    }

    function test_ownerRaisesTheAllowanceAndNothingElseChanges() public {
        // BEFORE: the preset's one-off allowance of 0.05 WETH, the agent a member, condition bytes located.
        (uint128 refill0, uint128 maxRefill0, uint64 period0, uint128 balance0,) = roles.allowances(p.allowanceKey);
        assertEq(balance0, p.budget, "balance before = budget");
        assertEq(p.budget, 0.05 ether, "budget is 0.05 WETH");
        assertEq(refill0, 0, "one-off before");
        assertEq(period0, 0, "one-off before");
        assertEq(uint256(_memberWord()), 1, "member before");
        assertTrue(_scopeWord() != bytes32(0), "scope word located");
        assertGt(address(uint160(uint256(_scopeWord()))).code.length, 0, "condition bytes located");
        bytes memory kept = _policyOtherThanAllowance();

        // The owner's transaction, checked itself (A2).
        Vm.Log[] memory logs = _raise();
        bool success;
        uint256 events;
        for (uint256 i = 0; i < logs.length; i++) {
            bytes32 t0 = logs[i].topics.length > 0 ? logs[i].topics[0] : bytes32(0);
            if (logs[i].emitter == address(safe) && t0 == EXECUTION_FAILURE) fail();
            if (logs[i].emitter == address(safe) && t0 == EXECUTION_SUCCESS) success = true;
            if (logs[i].emitter == address(roles) && t0 == SET_ALLOWANCE) {
                (bytes32 key, uint128 balance,, uint128 refill, uint64 period,) =
                    abi.decode(logs[i].data, (bytes32, uint128, uint128, uint128, uint64, uint64));
                assertEq(key, p.allowanceKey, "event key");
                assertEq(balance, RAISED, "event balance");
                assertEq(refill, 0, "event refill");
                assertEq(period, 0, "event period");
                events++;
            }
        }
        assertTrue(success, "Safe ExecutionSuccess");
        assertEq(events, 1, "exactly one SetAllowance");

        // The record read back: 0.10 WETH, still one-off, same maxRefill as the preset stored.
        (uint128 refill1, uint128 maxRefill1, uint64 period1, uint128 balance1,) = roles.allowances(p.allowanceKey);
        assertEq(balance1, RAISED, "balance after");
        assertGt(balance1, p.budget, "above the preset's budget");
        assertEq(refill1, 0, "one-off after");
        assertEq(period1, 0, "one-off after");
        assertEq(maxRefill1, maxRefill0, "maxRefill as the preset stored it");
        assertEq(maxRefill1, type(uint128).max, "maxRefill 0 is stored as the uint128 maximum");

        // A5/F1: the allowance balance is the only permission-policy change.
        assertEq(_policyOtherThanAllowance(), kept, "membership, conditions, approvals and Safe WETH unchanged");
        // F3: the owner-held approvals still constrain input to the budget.
        assertEq(IERC20(A.WETH).allowance(address(safe), A.PERMIT2), p.budget, "ERC-20 approval still 0.05 WETH");
        (uint160 p2amount,,) = IPermit2(A.PERMIT2).allowance(address(safe), A.WETH, U.ROUTER);
        assertEq(p2amount, p.budget, "Permit2 approval still 0.05 WETH");
    }

    function test_encoderIsTheTypedSetAllowanceCall() public view {
        U.OwnerCall memory c = RaiseAllowance.call(address(roles), p.allowanceKey, RAISED);
        assertEq(c.to, address(roles));
        assertEq(
            c.data,
            abi.encodeWithSignature(
                "setAllowance(bytes32,uint128,uint128,uint128,uint64,uint64)", p.allowanceKey, RAISED, 0, 0, 0, 0
            )
        );
    }
}
