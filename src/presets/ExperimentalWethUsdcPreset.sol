// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ConditionFlat, ParameterType, Operator} from "../interfaces/IRoles.sol";
import {UniswapV3SingleHopPreset as U} from "./UniswapV3SingleHopPreset.sol";

/// @notice Phase 1 name of the WETH -> USDC preset (spike #4). Since #7 the tree and the swap
/// calldata are built by UniswapV3SingleHopPreset; this library fixes the pair and keeps the
/// Phase 1 signatures, so the #4 to #6 tests and scripts run against the product preset unchanged.
/// Original description: one Roles v2.1.1 condition branch that
/// lets an agent call Universal Router 2.1.2 `execute(bytes,bytes[],uint256)` for exactly one
/// single-hop exact-in swap WETH -> USDC on the 0.05% pool, paid by the Safe, delivered to the Safe,
/// within a WETH allowance and above an owner-set price floor. The reusable product preset is #7.
///
/// Condition tree (flat, breadth-first; parent index in brackets):
///  0 [0]  Calldata  Matches                      execute(commands, inputs, deadline)
///  1 [0]  Dynamic   EqualTo   0x00               commands: V3_SWAP_EXACT_IN only, no allow-revert flag
///  2 [0]  Array     Matches                      inputs: exactly one element
///  3 [0]  Static    Pass                         deadline
///  4 [2]  AbiEncoded Matches                     inputs[0] = (recipient, amountIn, amountOutMin, path, payerIsUser, minHopPriceX36)
///  5 [4]  Static    EqualToAvatar                recipient = the Safe (full word)
///  6 [4]  Static    WithinAllowance key          amountIn within the WETH allowance
///  7 [4]  Static    GreaterThan 0                amountOutMin > 0
///  8 [4]  Dynamic   EqualTo   WETH|500|USDC      path: pair, fee tier, single hop
///  9 [4]  Static    EqualTo   true               payerIsUser
/// 10 [4]  Array     Matches                      minHopPriceX36: exactly one element
/// 11 [10] Static    GreaterThan floor - 1        per-hop floor >= owner floor
library ExperimentalWethUsdcPreset {
    /// Universal Router `execute(bytes,bytes[],uint256)`
    bytes4 internal constant EXECUTE_SELECTOR = U.EXECUTE_SELECTOR;
    /// Universal Router command V3_SWAP_EXACT_IN
    uint8 internal constant V3_SWAP_EXACT_IN = U.V3_SWAP_EXACT_IN;
    uint24 internal constant FEE = 500;

    function _params(bytes32 allowanceKey, uint256 floorX36) private pure returns (U.Params memory p) {
        p = U.demoParams();
        p.allowanceKey = allowanceKey;
        p.floorX36 = floorX36;
    }

    function path() internal pure returns (bytes memory) {
        return U.path(U.demoParams());
    }

    /// @notice The one swap shape the preset allows: execute(commands = V3_SWAP_EXACT_IN,
    /// inputs = [(recipient, amountIn, amountOutMin, path, payerIsUser = true, [hopFloorX36])], deadline).
    /// SwapLayout below gives the byte positions of its fields; keep the two together.
    function swapCalldata(
        address recipient,
        uint256 amountIn,
        uint256 amountOutMin,
        uint256 hopFloorX36,
        uint256 deadline
    ) internal pure returns (bytes memory) {
        return U.swapCalldata(U.demoParams(), recipient, amountIn, amountOutMin, hopFloorX36, deadline);
    }

    /// @param allowanceKey Roles allowance key for the input token (WETH).
    /// @param floorX36 Owner floor F = P * 10^24 for a minimum of P USDC per WETH; must be > 0.
    function conditions(bytes32 allowanceKey, uint256 floorX36) internal pure returns (ConditionFlat[] memory) {
        return U.conditions(_params(allowanceKey, floorX36));
    }

    /// @dev See UniswapV3SingleHopPreset.dynamicCompValue.
    function dynamicCompValue(bytes memory value) internal pure returns (bytes memory) {
        return U.dynamicCompValue(value);
    }
}

/// @notice Byte positions inside ExperimentalWethUsdcPreset.swapCalldata(...) (selector included).
/// test/Attribution.t.sol::test_calldataLayout pins them to the builder.
library SwapLayout {
    bytes4 internal constant EXECUTE = ExperimentalWethUsdcPreset.EXECUTE_SELECTOR;
    uint256 internal constant LENGTH = 4 + 0x260;
    /// commands data word: the one command byte, left-aligned
    uint256 internal constant COMMANDS_AT = 4 + 0x80;
    uint256 internal constant RECIPIENT_AT = 4 + 0x100;
    uint256 internal constant AMOUNT_IN_AT = 4 + 0x120;
    uint256 internal constant AMOUNT_OUT_MIN_AT = 4 + 0x140;
    uint256 internal constant PAYER_IS_USER_AT = 4 + 0x180;
    /// first path word: input token (20 bytes), fee (3 bytes), first 9 bytes of the output token
    uint256 internal constant PATH_HEAD_AT = 4 + 0x1e0;
    uint256 internal constant HOP_FLOOR_AT = 4 + 0x240;
}

/// @notice Parameters of the spike fixture and its controls (specs #4.5 to #4.7), shared by the
/// fork tests and the local-fork simulation so both run the same role and the same swap.
library SpikeParams {
    bytes32 internal constant ROLE_KEY = keccak256("bursar.spike4.agent");
    bytes32 internal constant ALLOWANCE_KEY = keccak256("bursar.spike4.WETH");
    uint256 internal constant SAFE_WETH = 1 ether; // demo funds on a fork only
    uint128 internal constant BUDGET = 0.05 ether; // Roles allowance, ERC-20 and Permit2 approval
    uint256 internal constant FLOOR_X36 = 1_000e24; // minimum 1,000 USDC per WETH: F = P * 10^24
    uint256 internal constant AMOUNT_IN = 0.01 ether;
    uint256 internal constant MIN_OUT = 10e6; // 10 USDC: > 0, below the market at the pinned block
}
