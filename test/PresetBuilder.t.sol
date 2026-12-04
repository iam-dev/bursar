// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SafeRolesFixture} from "./utils/SafeRolesFixture.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {ConditionFlat, ParameterType, Operator, ExecutionOptions} from "../src/interfaces/IRoles.sol";
import {ExperimentalWethUsdcPreset as P, SpikeParams as S} from "../src/presets/ExperimentalWethUsdcPreset.sol";

/// #4.4: the experimental preset has exactly the intended shape, and Roles v2.1.1 accepts it.
contract PresetBuilderTest is SafeRolesFixture {
    bytes32 constant KEY = S.ALLOWANCE_KEY;
    uint256 constant FLOOR = S.FLOOR_X36; // 1,000 USDC per WETH

    function _check(ConditionFlat memory c, uint8 parent, ParameterType t, Operator o, bytes memory comp)
        internal
        pure
    {
        assertEq(c.parent, parent, "parent");
        assertEq(uint8(c.paramType), uint8(t), "type");
        assertEq(uint8(c.operator), uint8(o), "operator");
        assertEq(c.compValue, comp, "compValue");
    }

    function test_shape() public pure {
        ConditionFlat[] memory c = P.conditions(KEY, FLOOR);
        assertEq(c.length, 12);
        _check(c[0], 0, ParameterType.Calldata, Operator.Matches, "");
        _check(c[1], 0, ParameterType.Dynamic, Operator.EqualTo, abi.encodePacked(uint256(32), uint256(1), bytes32(0)));
        _check(c[2], 0, ParameterType.Array, Operator.Matches, "");
        _check(c[3], 0, ParameterType.Static, Operator.Pass, "");
        _check(c[4], 2, ParameterType.AbiEncoded, Operator.Matches, "");
        _check(c[5], 4, ParameterType.Static, Operator.EqualToAvatar, "");
        _check(c[6], 4, ParameterType.Static, Operator.WithinAllowance, abi.encode(KEY));
        _check(c[7], 4, ParameterType.Static, Operator.GreaterThan, abi.encode(uint256(0)));
        _check(
            c[8],
            4,
            ParameterType.Dynamic,
            Operator.EqualTo,
            abi.encodePacked(uint256(32), uint256(43), A.WETH, uint24(500), A.USDC, bytes21(0))
        );
        _check(c[9], 4, ParameterType.Static, Operator.EqualTo, abi.encode(true));
        _check(c[10], 4, ParameterType.Array, Operator.Matches, "");
        _check(c[11], 10, ParameterType.Static, Operator.GreaterThan, abi.encode(FLOOR - 1));
    }

    function test_pathIsWeth500Usdc() public pure {
        assertEq(P.path(), abi.encodePacked(A.WETH, uint24(500), A.USDC));
        assertEq(P.path().length, 43);
    }

    function test_selectorIsExecuteWithDeadline() public pure {
        assertEq(P.EXECUTE_SELECTOR, bytes4(keccak256("execute(bytes,bytes[],uint256)")));
    }

    function test_rejectsZeroFloor() public {
        vm.expectRevert(bytes("floor"));
        this.build(0);
    }

    function build(uint256 floor) external pure returns (ConditionFlat[] memory) {
        return P.conditions(KEY, floor);
    }

    /// Roles runs its Integrity checks inside scopeFunction; a malformed tree reverts here.
    function test_rolesAcceptsTree() public {
        vm.startPrank(address(safe));
        roles.scopeTarget(KEY, A.UNIVERSAL_ROUTER_2_1_2);
        roles.scopeFunction(
            KEY, A.UNIVERSAL_ROUTER_2_1_2, P.EXECUTE_SELECTOR, P.conditions(KEY, FLOOR), ExecutionOptions.None
        );
        vm.stopPrank();
    }
}
