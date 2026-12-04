// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SpikeFixture} from "./utils/SpikeFixture.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {IERC20} from "../src/interfaces/IPermit2.sol";

/// #4.6 Positive control: the agent's authorized swap succeeds through its role.
contract PositiveControlTest is SpikeFixture {
    function test_positiveControl() public {
        uint256 wethBefore = IERC20(A.WETH).balanceOf(address(safe));
        uint256 usdcBefore = IERC20(A.USDC).balanceOf(address(safe));
        uint128 allowanceBefore = _allowanceBalance();

        vm.prank(agent);
        bool ok =
            roles.execTransactionWithRole(A.UNIVERSAL_ROUTER_2_1_2, 0, _swapCalldata(address(safe)), 0, ROLE_KEY, true);
        assertTrue(ok, "execution");

        uint256 usdcOut = IERC20(A.USDC).balanceOf(address(safe)) - usdcBefore;
        emit log_named_uint("fork block", block.number);
        emit log_named_uint("WETH in (wei)", AMOUNT_IN);
        emit log_named_uint("USDC out (6 decimals)", usdcOut);

        assertEq(wethBefore - IERC20(A.WETH).balanceOf(address(safe)), AMOUNT_IN, "WETH spent");
        assertGe(usdcOut, MIN_OUT, "amountOutMin");
        assertGe(usdcOut * 1e36 / AMOUNT_IN, FLOOR_X36, "realised price >= floor");
        assertEq(allowanceBefore - _allowanceBalance(), AMOUNT_IN, "allowance consumed");
        assertEq(IERC20(A.WETH).balanceOf(agent), 0, "agent WETH");
        assertEq(IERC20(A.USDC).balanceOf(agent), 0, "agent USDC");
    }
}
