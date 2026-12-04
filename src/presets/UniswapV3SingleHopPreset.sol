// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ConditionFlat, ParameterType, Operator, ExecutionOptions, IRoles} from "../interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../interfaces/IPermit2.sol";
import {BaseAddresses as A} from "../config/BaseAddresses.sol";

/// @notice The one preset Bursar supports (#7): a Zodiac Roles v2.1.1 role that may call
/// Universal Router 2.1.2 `execute(bytes,bytes[],uint256)` on Base for exactly one single-hop
/// exact-in Uniswap v3 swap tokenIn -> tokenOut on one fee tier, paid by the Safe, delivered to
/// the Safe, within an input allowance and at or above an owner-set price floor.
/// Documented in docs/presets/uniswap-v3-single-hop.md.
///
/// Condition tree (flat, breadth-first; parent index in brackets):
///  0 [0]  Calldata  Matches                      execute(commands, inputs, deadline)
///  1 [0]  Dynamic   EqualTo   0x00               commands: V3_SWAP_EXACT_IN only, no allow-revert flag
///  2 [0]  Array     Matches                      inputs: exactly one element
///  3 [0]  Static    Pass                         deadline
///  4 [2]  AbiEncoded Matches                     inputs[0] = (recipient, amountIn, amountOutMin, path, payerIsUser, minHopPriceX36)
///  5 [4]  Static    EqualToAvatar                recipient = the Safe (full word)
///  6 [4]  Static    WithinAllowance key          amountIn within the tokenIn allowance
///  7 [4]  Static    GreaterThan 0                amountOutMin > 0
///  8 [4]  Dynamic   EqualTo   tokenIn|fee|tokenOut   path: pair, fee tier, single hop
///  9 [4]  Static    EqualTo   true               payerIsUser
/// 10 [4]  Array     Matches                      minHopPriceX36: exactly one element
/// 11 [10] Static    GreaterThan floor - 1        per-hop floor >= owner floor
library UniswapV3SingleHopPreset {
    struct Params {
        bytes32 roleKey;
        bytes32 allowanceKey;
        address tokenIn;
        uint24 fee;
        address tokenOut;
        /// Minimum tokenOut base units per tokenIn base unit, times 10^36. For P whole tokenOut per
        /// whole tokenIn: P * 10^(36 + decimalsOut - decimalsIn). WETH -> USDC: P * 10^24.
        uint256 floorX36;
        /// Roles allowance balance for tokenIn; also the ERC-20 and Permit2 approval amount.
        uint128 budget;
    }

    /// One transaction the Safe makes on its owner's signature.
    struct OwnerCall {
        address to;
        bytes data;
    }

    /// Universal Router `execute(bytes,bytes[],uint256)`
    bytes4 internal constant EXECUTE_SELECTOR = 0x3593564c;
    /// Universal Router command V3_SWAP_EXACT_IN
    uint8 internal constant V3_SWAP_EXACT_IN = 0x00;
    address internal constant ROUTER = A.UNIVERSAL_ROUTER_2_1_2;

    /// @notice Parameters of the Phase 1 fixture and of the demonstration: WETH -> USDC on the
    /// 0.05% pool, 0.05 WETH budget, floor 1,000 USDC per WETH.
    function demoParams() internal pure returns (Params memory p) {
        p.roleKey = keccak256("bursar.spike4.agent");
        p.allowanceKey = keccak256("bursar.spike4.WETH");
        p.tokenIn = A.WETH;
        p.fee = 500;
        p.tokenOut = A.USDC;
        p.floorX36 = 1_000e24;
        p.budget = 0.05 ether;
    }

    /// @notice Rejects parameters that cannot describe the preset. Called by `conditions` and
    /// `ownerCalls`. It does not check that the tokens exist, that a pool exists for the pair and
    /// fee, or that the floor is a sensible price for the pair and its decimals (a floor of 1 is
    /// accepted and restricts almost nothing): those are the owner's to check.
    function validate(Params memory p) internal pure {
        // Roles never authorizes the zero role key; a zero allowance key is almost certainly unset.
        require(p.roleKey != bytes32(0) && p.allowanceKey != bytes32(0), "key");
        require(p.floorX36 > 0, "floor");
        require(p.budget > 0, "budget");
        require(p.tokenIn != address(0) && p.tokenOut != address(0) && p.tokenIn != p.tokenOut, "token");
        require(p.fee > 0, "fee");
    }

    function path(Params memory p) internal pure returns (bytes memory) {
        return abi.encodePacked(p.tokenIn, p.fee, p.tokenOut);
    }

    /// @notice The one swap shape the preset allows: execute(commands = V3_SWAP_EXACT_IN,
    /// inputs = [(recipient, amountIn, amountOutMin, path, payerIsUser = true, [hopFloorX36])], deadline).
    function swapCalldata(
        Params memory p,
        address recipient,
        uint256 amountIn,
        uint256 amountOutMin,
        uint256 hopFloorX36,
        uint256 deadline
    ) internal pure returns (bytes memory) {
        uint256[] memory minHopPriceX36 = new uint256[](1);
        minHopPriceX36[0] = hopFloorX36;
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(recipient, amountIn, amountOutMin, path(p), true, minHopPriceX36);
        return abi.encodeWithSelector(EXECUTE_SELECTOR, abi.encodePacked(V3_SWAP_EXACT_IN), inputs, deadline);
    }

    function conditions(Params memory p) internal pure returns (ConditionFlat[] memory c) {
        validate(p);
        c = new ConditionFlat[](12);
        c[0] = ConditionFlat(0, ParameterType.Calldata, Operator.Matches, "");
        c[1] = ConditionFlat(
            0, ParameterType.Dynamic, Operator.EqualTo, dynamicCompValue(abi.encodePacked(V3_SWAP_EXACT_IN))
        );
        c[2] = ConditionFlat(0, ParameterType.Array, Operator.Matches, "");
        c[3] = ConditionFlat(0, ParameterType.Static, Operator.Pass, "");
        c[4] = ConditionFlat(2, ParameterType.AbiEncoded, Operator.Matches, "");
        c[5] = ConditionFlat(4, ParameterType.Static, Operator.EqualToAvatar, "");
        c[6] = ConditionFlat(4, ParameterType.Static, Operator.WithinAllowance, abi.encode(p.allowanceKey));
        c[7] = ConditionFlat(4, ParameterType.Static, Operator.GreaterThan, abi.encode(uint256(0)));
        c[8] = ConditionFlat(4, ParameterType.Dynamic, Operator.EqualTo, dynamicCompValue(path(p)));
        c[9] = ConditionFlat(4, ParameterType.Static, Operator.EqualTo, abi.encode(true));
        c[10] = ConditionFlat(4, ParameterType.Array, Operator.Matches, "");
        // GreaterThan is strict: compare against floor - 1 to allow exactly the floor.
        c[11] = ConditionFlat(10, ParameterType.Static, Operator.GreaterThan, abi.encode(p.floorX36 - 1));
    }

    /// @notice The six transactions that apply the preset, in order. Each is made by the Safe on
    /// its owner's signature; the agent makes none of them. Approvals are owner-held: the Safe
    /// approves Permit2 for tokenIn and Permit2 approves the router, both capped at the budget.
    ///
    /// PRECONDITION: `p.roleKey` has no earlier grants on this Roles module. These calls add; they
    /// revoke nothing. A wider grant already made for the same role key (an allowed target, another
    /// allowed or scoped function) survives them and stays usable by the agent
    /// (test/PresetNoOverlap.t.sol, test_preexistingGrantSurvives). Whether a live role has only
    /// these grants is a question for the inspector (#10), not something this list establishes.
    ///
    /// The Permit2 and ERC-20 approvals are consumed by swaps. After the budget is spent, a new
    /// allowance alone does not restore spending: calls 0 to 2 are needed again.
    /// @param roles The Roles module of the Safe (owner = avatar = target = the Safe).
    /// @param agent The address that becomes a member of the role.
    /// @param permit2Expiry Expiry of the Permit2 approval; must be > 0 (0 would mean this block only).
    function ownerCalls(Params memory p, address roles, address agent, uint48 permit2Expiry)
        internal
        pure
        returns (OwnerCall[] memory calls)
    {
        validate(p);
        require(permit2Expiry > 0, "expiry");
        require(agent != address(0) && agent != roles, "agent");
        bytes32[] memory keys = new bytes32[](1);
        keys[0] = p.roleKey;
        bool[] memory member = new bool[](1);
        member[0] = true;

        calls = new OwnerCall[](6);
        calls[0] = OwnerCall(p.tokenIn, abi.encodeCall(IERC20.approve, (A.PERMIT2, p.budget)));
        calls[1] = OwnerCall(
            A.PERMIT2, abi.encodeCall(IPermit2.approve, (p.tokenIn, ROUTER, uint160(p.budget), permit2Expiry))
        );
        // One-off allowance: balance = budget, no refill.
        calls[2] = OwnerCall(roles, abi.encodeCall(IRoles.setAllowance, (p.allowanceKey, p.budget, 0, 0, 0, 0)));
        calls[3] = OwnerCall(roles, abi.encodeCall(IRoles.scopeTarget, (p.roleKey, ROUTER)));
        calls[4] = OwnerCall(
            roles,
            abi.encodeCall(
                IRoles.scopeFunction, (p.roleKey, ROUTER, EXECUTE_SELECTOR, conditions(p), ExecutionOptions.None)
            )
        );
        // Membership last: the role is fully scoped before the agent can use it.
        calls[5] = OwnerCall(roles, abi.encodeCall(IRoles.assignRoles, (agent, keys, member)));
    }

    /// @notice Fingerprint of the condition tree only: keccak256 of the ABI encoding of the twelve
    /// nodes passed to scopeFunction. It covers the allowance key, the path (pair and fee) and the
    /// floor. It does NOT cover the role key, the router address, the function selector, the
    /// execution options, the budget, the approvals, the agent or the membership, and it is not
    /// claimed to equal anything Roles stores. A matching fingerprint alone is not a
    /// configuration match.
    function conditionsHash(Params memory p) internal pure returns (bytes32) {
        return keccak256(abi.encode(conditions(p)));
    }

    /// @dev Roles v2.1.1 expects an EqualTo compValue for a non-inline value as plain
    /// `abi.encode(value)`; its Packer removes the leading offset word itself
    /// (Packer._removeExtraneousOffsets) before hashing.
    function dynamicCompValue(bytes memory value) internal pure returns (bytes memory) {
        return abi.encode(value);
    }
}
