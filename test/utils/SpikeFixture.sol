// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SafeRolesFixture} from "./SafeRolesFixture.sol";
import {BaseAddresses as A} from "../../src/config/BaseAddresses.sol";
import {ExecutionOptions} from "../../src/interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../../src/interfaces/IPermit2.sol";
import {ExperimentalWethUsdcPreset as P} from "../../src/presets/ExperimentalWethUsdcPreset.sol";

/// @notice SafeRolesFixture plus the experimental preset applied by the owner through the Safe.
/// Parameters are fixed in docs/specs/04-router-spike.md (subtask 4.5).
abstract contract SpikeFixture is SafeRolesFixture {
    bytes32 internal constant ROLE_KEY = keccak256("bursar.spike4.agent");
    bytes32 internal constant ALLOWANCE_KEY = keccak256("bursar.spike4.WETH");

    uint256 internal constant SAFE_WETH = 1 ether; // demo funds on the fork only
    uint128 internal constant BUDGET = 0.05 ether; // allowance, ERC-20 and Permit2 approval
    uint256 internal constant FLOOR_X36 = 1_000e24; // minimum 1,000 USDC per WETH: F = P * 10^24
    uint48 internal permit2Expiry;

    // The swap used by the controls (spec 4.6 / 4.7).
    uint256 internal constant AMOUNT_IN = 0.01 ether;
    uint256 internal constant MIN_OUT = 10e6; // 10 USDC: > 0, below the market at the pinned block

    function setUp() public virtual override {
        super.setUp();
        deal(A.WETH, address(safe), SAFE_WETH);
        permit2Expiry = uint48(block.timestamp + 1 days);

        // Owner-held approvals: Safe -> Permit2 -> router, both capped at the budget.
        _safeCall(A.WETH, abi.encodeCall(IERC20.approve, (A.PERMIT2, BUDGET)));
        _safeCall(
            A.PERMIT2,
            abi.encodeCall(IPermit2.approve, (A.WETH, A.UNIVERSAL_ROUTER_2_1_2, uint160(BUDGET), permit2Expiry))
        );

        // One-off allowance: balance = budget, no refill.
        _safeCall(address(roles), abi.encodeCall(roles.setAllowance, (ALLOWANCE_KEY, BUDGET, 0, 0, 0, 0)));

        // Role: agent is a member; only the router, only execute, only the preset's swap.
        bytes32[] memory keys = new bytes32[](1);
        keys[0] = ROLE_KEY;
        bool[] memory member = new bool[](1);
        member[0] = true;
        _safeCall(address(roles), abi.encodeCall(roles.assignRoles, (agent, keys, member)));
        _safeCall(address(roles), abi.encodeCall(roles.scopeTarget, (ROLE_KEY, A.UNIVERSAL_ROUTER_2_1_2)));
        _safeCall(
            address(roles),
            abi.encodeCall(
                roles.scopeFunction,
                (
                    ROLE_KEY,
                    A.UNIVERSAL_ROUTER_2_1_2,
                    P.EXECUTE_SELECTOR,
                    P.conditions(ALLOWANCE_KEY, FLOOR_X36),
                    ExecutionOptions.None
                )
            )
        );
    }

    /// @dev Universal Router execute(commands = 0x00, inputs = [V3_SWAP_EXACT_IN], deadline).
    function _swapCalldata(address recipient) internal view returns (bytes memory) {
        uint256[] memory minHopPriceX36 = new uint256[](1);
        minHopPriceX36[0] = FLOOR_X36;
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(recipient, AMOUNT_IN, MIN_OUT, P.path(), true, minHopPriceX36);
        return abi.encodeWithSelector(P.EXECUTE_SELECTOR, hex"00", inputs, block.timestamp + 600);
    }

    function _allowanceBalance() internal view returns (uint128 balance) {
        (,,, balance,) = roles.allowances(ALLOWANCE_KEY);
    }
}
