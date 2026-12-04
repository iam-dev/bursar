// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SpikeFixture} from "./utils/SpikeFixture.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {IRoles, Status} from "../src/interfaces/IRoles.sol";
import {IERC20} from "../src/interfaces/IPermit2.sol";

/// #4.7 First negative control. Own contract, so setUp builds a fresh state identical to the
/// positive control's: nothing carries over from 4.6. Same call, only the recipient differs.
contract NegativeRecipientTest is SpikeFixture {
    function test_negative_recipient() public {
        uint256 wethBefore = IERC20(A.WETH).balanceOf(address(safe));
        uint256 usdcBefore = IERC20(A.USDC).balanceOf(address(safe));
        uint128 allowanceBefore = _allowanceBalance();
        assertEq(allowanceBefore, BUDGET, "same starting allowance as 4.6");

        // Roles rejects before the router runs: recipient fails EqualToAvatar (an EqualTo on the
        // full word against the Safe), reported as ParameterNotAllowed with no extra info.
        vm.prank(agent);
        vm.expectRevert(
            abi.encodeWithSelector(IRoles.ConditionViolation.selector, Status.ParameterNotAllowed, bytes32(0))
        );
        roles.execTransactionWithRole(A.UNIVERSAL_ROUTER_2_1_2, 0, _swapCalldata(agent), 0, ROLE_KEY, true);

        assertEq(IERC20(A.WETH).balanceOf(address(safe)), wethBefore, "Safe WETH unchanged");
        assertEq(IERC20(A.USDC).balanceOf(address(safe)), usdcBefore, "Safe USDC unchanged");
        assertEq(_allowanceBalance(), allowanceBefore, "allowance unchanged");
        assertEq(IERC20(A.USDC).balanceOf(agent), 0, "agent received nothing");
    }
}
