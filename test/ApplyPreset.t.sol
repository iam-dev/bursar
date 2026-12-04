// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SpikeFixture} from "./utils/SpikeFixture.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {IRoles, Status} from "../src/interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../src/interfaces/IPermit2.sol";

/// #4.5: the onchain state after the owner applied the preset is what the spec says.
/// Roles v2.1.1 has no getters for membership or scoping, so those are confirmed by behaviour.
contract ApplyPresetTest is SpikeFixture {
    function test_allowanceStruct() public view {
        (uint128 refill, uint128 maxRefill, uint64 period, uint128 balance, uint64 timestamp) =
            roles.allowances(ALLOWANCE_KEY);
        assertEq(balance, BUDGET, "balance");
        assertEq(refill, 0, "refill");
        // setAllowance stores maxRefill 0 as type(uint128).max ("no cap"); irrelevant here because
        // refill and period are 0, so the balance is never topped up.
        assertEq(maxRefill, type(uint128).max, "maxRefill");
        assertEq(period, 0, "period");
        // timestamp 0 means "now": stored as the block time of setAllowance.
        assertEq(timestamp, block.timestamp, "timestamp");
    }

    function test_erc20ApprovalCappedAtBudget() public view {
        assertEq(IERC20(A.WETH).allowance(address(safe), A.PERMIT2), BUDGET);
        assertEq(IERC20(A.WETH).allowance(address(safe), A.UNIVERSAL_ROUTER_2_1_2), 0, "no direct router approval");
    }

    function test_permit2ApprovalCappedWithExpiry() public view {
        (uint160 amount, uint48 expiration,) =
            IPermit2(A.PERMIT2).allowance(address(safe), A.WETH, A.UNIVERSAL_ROUTER_2_1_2);
        assertEq(amount, BUDGET, "amount");
        assertEq(expiration, permit2Expiry, "expiry");
    }

    function test_safeHoldsDemoWeth() public view {
        assertEq(IERC20(A.WETH).balanceOf(address(safe)), SAFE_WETH);
    }

    function test_nonMemberRejected() public {
        // Not an enabled module of Roles, so the zodiac Modifier rejects it before any role check.
        address stranger = makeAddr("stranger");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSignature("NotAuthorized(address)", stranger));
        roles.execTransactionWithRole(A.UNIVERSAL_ROUTER_2_1_2, 0, hex"3593564c", 0, ROLE_KEY, true);
    }

    function test_memberScopedToRouterOnly() public {
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(IRoles.ConditionViolation.selector, Status.TargetAddressNotAllowed, bytes32(0))
        );
        roles.execTransactionWithRole(A.WETH, 0, abi.encodeCall(IERC20.approve, (agent, 1)), 0, ROLE_KEY, true);
    }

    function test_memberScopedToExecuteOnly() public {
        // execute(bytes,bytes[]) without deadline: a different selector on the same target
        bytes memory data = abi.encodeWithSignature("execute(bytes,bytes[])", hex"00", new bytes[](0));
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(IRoles.ConditionViolation.selector, Status.FunctionNotAllowed, bytes32(bytes4(data)))
        );
        roles.execTransactionWithRole(A.UNIVERSAL_ROUTER_2_1_2, 0, data, 0, ROLE_KEY, true);
    }
}
