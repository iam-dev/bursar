// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SafeRolesFixture} from "./SafeRolesFixture.sol";
import {BaseAddresses as A} from "../../src/config/BaseAddresses.sol";
import {UniswapV3SingleHopPreset as U} from "../../src/presets/UniswapV3SingleHopPreset.sol";
import {ExperimentalWethUsdcPreset as P, SpikeParams as S} from "../../src/presets/ExperimentalWethUsdcPreset.sol";

/// @notice SafeRolesFixture plus the preset applied by the owner through the Safe, with the demo
/// parameters (UniswapV3SingleHopPreset.demoParams, equal to SpikeParams).
/// Parameters are fixed in docs/specs/04-router-spike.md (subtask 4.5).
abstract contract SpikeFixture is SafeRolesFixture {
    bytes32 internal constant ROLE_KEY = S.ROLE_KEY;
    bytes32 internal constant ALLOWANCE_KEY = S.ALLOWANCE_KEY;
    uint256 internal constant SAFE_WETH = S.SAFE_WETH;
    uint128 internal constant BUDGET = S.BUDGET;
    uint256 internal constant FLOOR_X36 = S.FLOOR_X36;
    uint48 internal permit2Expiry;

    // The swap used by the controls (spec 4.6 / 4.7).
    uint256 internal constant AMOUNT_IN = S.AMOUNT_IN;
    uint256 internal constant MIN_OUT = S.MIN_OUT;

    function setUp() public virtual override {
        super.setUp();
        deal(A.WETH, address(safe), SAFE_WETH);
        permit2Expiry = uint48(block.timestamp + 1 days);

        // The owner applies the preset (#7): owner-held approvals Safe -> Permit2 -> router capped at
        // the budget, the one-off allowance, the role scoped to the router's execute with the
        // preset's conditions, and last the agent's membership.
        U.OwnerCall[] memory calls = U.ownerCalls(U.demoParams(), address(roles), agent, permit2Expiry);
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
    }

    /// @dev Universal Router execute(commands = 0x00, inputs = [V3_SWAP_EXACT_IN], deadline).
    function _swapCalldata(address recipient) internal view returns (bytes memory) {
        return P.swapCalldata(recipient, AMOUNT_IN, MIN_OUT, FLOOR_X36, block.timestamp + 600);
    }

    function _allowanceBalance() internal view returns (uint128 balance) {
        (,,, balance,) = roles.allowances(ALLOWANCE_KEY);
    }
}
