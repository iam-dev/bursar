// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ParameterControlBase} from "./ParameterControls.t.sol";
import {PresetLiterals} from "./UniswapPreset.t.sol";
import {IRoles} from "../src/interfaces/IRoles.sol";
import {RawResult} from "../src/sim/Classifier.sol";

/// @notice #7.7: calldata mutation regression, in place of the 7.4r reviewer's scratch tests
/// (which were not kept). Roles and the Universal Router each decode the same calldata. Every
/// variant below is sent by the agent through the role, on the preset's own state, and must end
/// in one of three ways:
///   - rejected: the Roles call reverts and nothing changed;
///   - failed inside: Roles allowed the call, the Safe's call failed and nothing changed;
///   - the bounded swap: only the Safe's WETH went out, within the allowance; the Roles allowance
///     and both approvals fell by exactly that amount; the Safe received USDC at or above the
///     owner floor; no other tracked balance or approval moved.
/// Anything else fails the test. This is evidence over the listed and sampled variants, not a
/// proof about every encoding.
contract PresetCalldataMutationTest is ParameterControlBase, PresetLiterals {
    uint8 internal constant REJECTED = 0;
    uint8 internal constant FAILED_INSIDE = 1;
    uint8 internal constant SWAPPED = 2;

    /// Gas given to each call. A mutated offset or length can make a decoder expand memory without
    /// bound; such a call runs out of gas, which is a rejection with nothing changed. The positive
    /// control uses well under one million.
    uint256 internal constant CALL_GAS = 30_000_000;

    /// @dev One mutated call from the starting state, held to the three outcomes above. Returns
    /// which one (the counts live in the caller's memory: state is reverted between calls).
    function _run(bytes memory data) internal returns (uint8) {
        vm.revertToState(start);
        State memory b = _state();
        RawResult memory r;
        bytes memory call_ =
            abi.encodeCall(IRoles.execTransactionWithRoleReturnData, (L_ROUTER, 0, data, 0, L_ROLE_KEY, false));
        vm.prank(agent);
        (r.success, r.data) = address(roles).call{gas: CALL_GAS}(call_);
        if (!r.success) {
            _assertUnchanged(b);
            return REJECTED;
        }
        (bool inner,) = abi.decode(r.data, (bool, bytes));
        if (!inner) {
            _assertUnchanged(b);
            return FAILED_INSIDE;
        }
        State memory a = _state();
        uint256 spent = b.safeWeth - a.safeWeth;
        uint256 gained = a.safeUsdc - b.safeUsdc;
        assertGt(spent, 0, "an executed swap spends input");
        assertLe(spent, b.rolesAllowance, "within the allowance");
        assertEq(b.rolesAllowance - a.rolesAllowance, spent, "Roles allowance fell by the input");
        assertEq(b.erc20ToPermit2 - a.erc20ToPermit2, spent, "ERC-20 approval fell by the input");
        assertEq(b.permit2ToRouter - a.permit2ToRouter, spent, "Permit2 approval fell by the input");
        assertGe(gained * 1e36, spent * L_FLOOR, "the Safe received output at or above the owner floor");
        // Nothing else moved: with the five swap fields put back, the state equals the start.
        a.safeWeth = b.safeWeth;
        a.safeUsdc = b.safeUsdc;
        a.rolesAllowance = b.rolesAllowance;
        a.erc20ToPermit2 = b.erc20ToPermit2;
        a.permit2ToRouter = b.permit2ToRouter;
        assertEq(keccak256(abi.encode(a)), keccak256(abi.encode(b)), "something outside the swap changed");
        return SWAPPED;
    }

    function _set(bytes memory d, uint256 at, uint256 v) internal pure {
        assembly {
            mstore(add(add(d, 32), at), v)
        }
    }

    function _values(uint256 orig, address agent_) internal pure returns (uint256[14] memory v) {
        unchecked {
            v = [
                0,
                1,
                0x20,
                0x40,
                0x60,
                orig + 1,
                orig - 1,
                orig + 32,
                orig - 32,
                orig * 2,
                orig | (1 << 160),
                orig ^ (1 << 255),
                uint256(uint160(agent_)),
                type(uint256).max
            ];
        }
    }

    /// Every 32-byte word of the permitted calldata (offsets, lengths, the inputs[0] length word,
    /// every value, the padded path) set to fourteen values each.
    function test_everyWordMutation() public {
        bytes memory base = _encode(_positive());
        uint256 words = (base.length - 4) / 32;
        assertEq((base.length - 4) % 32, 0, "calldata is whole words after the selector");
        assertGe(words, 19, "the sweep covers the whole encoding");
        uint256[3] memory n;
        assertEq(_run(base), SWAPPED, "the unmodified calldata is the bounded swap");
        for (uint256 w = 0; w < words; w++) {
            uint256 at = 4 + 32 * w;
            uint256 orig = _word(base, at);
            uint256[14] memory vs = _values(orig, agent);
            for (uint256 i = 0; i < vs.length; i++) {
                if (vs[i] == orig) continue;
                bytes memory d = bytes.concat(base);
                _set(d, at, vs[i]);
                n[_run(d)]++;
            }
        }
        emit log_named_uint("variants", n[0] + n[1] + n[2]);
        emit log_named_uint("rejected (Roles call reverted), nothing changed", n[REJECTED]);
        emit log_named_uint("allowed, failed inside, nothing changed", n[FAILED_INSIDE]);
        emit log_named_uint("bounded swap", n[SWAPPED]);
        assertGt(n[REJECTED], 0, "some variants are rejected");
        assertGt(n[SWAPPED], 0, "some variants are accepted and execute, so the check is not vacuous");
    }

    /// Data after the end of the encoding, which Roles does not check.
    function test_trailingData() public {
        bytes memory base = _encode(_positive());
        bytes memory approve = abi.encodeWithSignature("approve(address,uint256)", agent, type(uint256).max);
        bytes[6] memory tails = [
            bytes(hex"00"),
            bytes(hex"ff"),
            abi.encode(uint256(1)),
            abi.encode(agent, type(uint256).max),
            approve,
            bytes.concat(base)
        ];
        uint256[3] memory n;
        for (uint256 i = 0; i < tails.length; i++) {
            n[_run(bytes.concat(base, tails[i]))]++;
        }
        emit log_named_uint("rejected (Roles call reverted), nothing changed", n[REJECTED]);
        emit log_named_uint("allowed, failed inside, nothing changed", n[FAILED_INSIDE]);
        emit log_named_uint("bounded swap", n[SWAPPED]);
    }

    /// The same check with one random word set to a random value.
    function testFuzz_oneWordMutation(uint256 word, uint256 value) public {
        bytes memory d = _encode(_positive());
        _set(d, 4 + 32 * (word % ((d.length - 4) / 32)), value);
        _run(d);
    }

    /// And with two random words, so an offset and the data it points at can change together.
    function testFuzz_twoWordMutation(uint256 w1, uint256 v1, uint256 w2, uint256 v2) public {
        bytes memory d = _encode(_positive());
        uint256 words = (d.length - 4) / 32;
        _set(d, 4 + 32 * (w1 % words), v1);
        _set(d, 4 + 32 * (w2 % words), v2);
        _run(d);
    }
}
