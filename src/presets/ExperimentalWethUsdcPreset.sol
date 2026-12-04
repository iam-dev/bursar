// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ConditionFlat, ParameterType, Operator} from "../interfaces/IRoles.sol";
import {BaseAddresses as A} from "../config/BaseAddresses.sol";

/// @notice EXPERIMENTAL preset (spike #4, test fixture only): one Roles v2.1.1 condition branch that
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
    bytes4 internal constant EXECUTE_SELECTOR = 0x3593564c;
    /// Universal Router command V3_SWAP_EXACT_IN
    uint8 internal constant V3_SWAP_EXACT_IN = 0x00;
    uint24 internal constant FEE = 500;

    function path() internal pure returns (bytes memory) {
        return abi.encodePacked(A.WETH, FEE, A.USDC);
    }

    /// @param allowanceKey Roles allowance key for the input token (WETH).
    /// @param floorX36 Owner floor F = P * 10^24 for a minimum of P USDC per WETH; must be > 0.
    function conditions(bytes32 allowanceKey, uint256 floorX36) internal pure returns (ConditionFlat[] memory c) {
        require(floorX36 > 0, "floor");
        c = new ConditionFlat[](12);
        c[0] = ConditionFlat(0, ParameterType.Calldata, Operator.Matches, "");
        c[1] = ConditionFlat(0, ParameterType.Dynamic, Operator.EqualTo, dynamicCompValue(abi.encodePacked(V3_SWAP_EXACT_IN)));
        c[2] = ConditionFlat(0, ParameterType.Array, Operator.Matches, "");
        c[3] = ConditionFlat(0, ParameterType.Static, Operator.Pass, "");
        c[4] = ConditionFlat(2, ParameterType.AbiEncoded, Operator.Matches, "");
        c[5] = ConditionFlat(4, ParameterType.Static, Operator.EqualToAvatar, "");
        c[6] = ConditionFlat(4, ParameterType.Static, Operator.WithinAllowance, abi.encode(allowanceKey));
        c[7] = ConditionFlat(4, ParameterType.Static, Operator.GreaterThan, abi.encode(uint256(0)));
        c[8] = ConditionFlat(4, ParameterType.Dynamic, Operator.EqualTo, dynamicCompValue(path()));
        c[9] = ConditionFlat(4, ParameterType.Static, Operator.EqualTo, abi.encode(true));
        c[10] = ConditionFlat(4, ParameterType.Array, Operator.Matches, "");
        // GreaterThan is strict: compare against floor - 1 to allow exactly the floor.
        c[11] = ConditionFlat(10, ParameterType.Static, Operator.GreaterThan, abi.encode(floorX36 - 1));
    }

    /// @dev Roles compares a Dynamic value as keccak256 of its ABI encoding without the head
    /// offset: length word followed by the data right-padded to 32 bytes.
    function dynamicCompValue(bytes memory value) internal pure returns (bytes memory) {
        bytes memory encoded = abi.encode(value); // offset | length | padded data
        bytes memory out = new bytes(encoded.length - 32);
        for (uint256 i; i < out.length; ++i) {
            out[i] = encoded[i + 32];
        }
        return out;
    }
}
