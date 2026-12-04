// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ConditionFlat, ParameterType, Operator, ExecutionOptions} from "../src/interfaces/IRoles.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";
import {SafeRolesFixture} from "./utils/SafeRolesFixture.sol";

/// @notice Expected values of the supported preset, written out as literals. Nothing here is
/// computed by the preset library (spec #7, amendment 2): a mistake in the library shows as a
/// difference from these values, not as agreement with itself.
abstract contract PresetLiterals is Test {
    bytes32 internal constant L_ROLE_KEY = keccak256("bursar.spike4.agent");
    bytes32 internal constant L_ALLOWANCE_KEY = keccak256("bursar.spike4.WETH");
    address internal constant L_ROUTER = 0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40;
    address internal constant L_PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    address internal constant L_WETH = 0x4200000000000000000000000000000000000006;
    address internal constant L_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address internal constant L_CBBTC = 0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf;
    bytes4 internal constant L_EXECUTE = 0x3593564c; // execute(bytes,bytes[],uint256)
    uint128 internal constant L_BUDGET = 0.05 ether;
    uint256 internal constant L_FLOOR = 1_000e24; // 1,000 USDC per WETH

    /// WETH ‖ fee 500 ‖ USDC, 43 bytes
    bytes internal constant L_PATH =
        hex"42000000000000000000000000000000000000060001f4833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

    function _checkNode(ConditionFlat memory c, uint8 parent, ParameterType t, Operator o, bytes memory comp)
        internal
        pure
    {
        assertEq(c.parent, parent, "parent");
        assertEq(uint8(c.paramType), uint8(t), "type");
        assertEq(uint8(c.operator), uint8(o), "operator");
        assertEq(c.compValue, comp, "compValue");
    }

    /// The twelve nodes for the demo parameters. `pathComp` is the compValue of node 8.
    function _checkLiteralTree(ConditionFlat[] memory c, bytes memory pathComp, uint256 floor) internal pure {
        assertEq(c.length, 12, "node count");
        _checkNode(c[0], 0, ParameterType.Calldata, Operator.Matches, "");
        _checkNode(
            c[1], 0, ParameterType.Dynamic, Operator.EqualTo, abi.encodePacked(uint256(32), uint256(1), bytes32(0))
        );
        _checkNode(c[2], 0, ParameterType.Array, Operator.Matches, "");
        _checkNode(c[3], 0, ParameterType.Static, Operator.Pass, "");
        _checkNode(c[4], 2, ParameterType.AbiEncoded, Operator.Matches, "");
        _checkNode(c[5], 4, ParameterType.Static, Operator.EqualToAvatar, "");
        _checkNode(c[6], 4, ParameterType.Static, Operator.WithinAllowance, abi.encode(L_ALLOWANCE_KEY));
        _checkNode(c[7], 4, ParameterType.Static, Operator.GreaterThan, abi.encode(uint256(0)));
        _checkNode(c[8], 4, ParameterType.Dynamic, Operator.EqualTo, pathComp);
        _checkNode(c[9], 4, ParameterType.Static, Operator.EqualTo, abi.encode(true));
        _checkNode(c[10], 4, ParameterType.Array, Operator.Matches, "");
        _checkNode(c[11], 10, ParameterType.Static, Operator.GreaterThan, abi.encode(floor - 1));
    }

    /// The same twelve nodes as values, for encoding expected calls and events by hand.
    function _literalTree() internal pure returns (ConditionFlat[] memory c) {
        c = new ConditionFlat[](12);
        c[0] = ConditionFlat(0, ParameterType.Calldata, Operator.Matches, "");
        c[1] = ConditionFlat(
            0, ParameterType.Dynamic, Operator.EqualTo, abi.encodePacked(uint256(32), uint256(1), bytes32(0))
        );
        c[2] = ConditionFlat(0, ParameterType.Array, Operator.Matches, "");
        c[3] = ConditionFlat(0, ParameterType.Static, Operator.Pass, "");
        c[4] = ConditionFlat(2, ParameterType.AbiEncoded, Operator.Matches, "");
        c[5] = ConditionFlat(4, ParameterType.Static, Operator.EqualToAvatar, "");
        c[6] = ConditionFlat(4, ParameterType.Static, Operator.WithinAllowance, abi.encode(L_ALLOWANCE_KEY));
        c[7] = ConditionFlat(4, ParameterType.Static, Operator.GreaterThan, abi.encode(uint256(0)));
        c[8] = ConditionFlat(4, ParameterType.Dynamic, Operator.EqualTo, _demoPathComp());
        c[9] = ConditionFlat(4, ParameterType.Static, Operator.EqualTo, abi.encode(true));
        c[10] = ConditionFlat(4, ParameterType.Array, Operator.Matches, "");
        c[11] = ConditionFlat(10, ParameterType.Static, Operator.GreaterThan, abi.encode(L_FLOOR - 1));
    }

    function _demoPathComp() internal pure returns (bytes memory) {
        return abi.encodePacked(uint256(32), uint256(43), L_PATH, bytes21(0));
    }
}

/// #7.1: the parameterised library builds the Phase 1 tree and the Phase 1 swap calldata.
contract UniswapPresetTest is PresetLiterals {
    function test_pathLiteralIsWellFormed() public pure {
        assertEq(L_PATH.length, 43);
        assertEq(L_PATH, abi.encodePacked(L_WETH, uint24(500), L_USDC));
    }

    function test_demoParamsEqualLiterals() public pure {
        U.Params memory p = U.demoParams();
        assertEq(p.roleKey, L_ROLE_KEY, "role key");
        assertEq(p.allowanceKey, L_ALLOWANCE_KEY, "allowance key");
        assertEq(p.tokenIn, L_WETH, "tokenIn");
        assertEq(p.fee, 500, "fee");
        assertEq(p.tokenOut, L_USDC, "tokenOut");
        assertEq(p.floorX36, L_FLOOR, "floor");
        assertEq(p.budget, L_BUDGET, "budget");
        assertEq(U.ROUTER, L_ROUTER, "router");
        assertEq(U.EXECUTE_SELECTOR, L_EXECUTE, "selector");
        assertEq(L_EXECUTE, bytes4(keccak256("execute(bytes,bytes[],uint256)")), "selector preimage");
    }

    function test_demoTreeEqualsLiteralShape() public pure {
        _checkLiteralTree(U.conditions(U.demoParams()), _demoPathComp(), L_FLOOR);
    }

    function test_swapCalldataEqualsLiteral() public pure {
        address recipient = address(0xBEEF);
        uint256 deadline = 1_800_000_000;
        uint256[] memory floors = new uint256[](1);
        floors[0] = L_FLOOR;
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(recipient, uint256(0.01 ether), uint256(10e6), L_PATH, true, floors);
        bytes memory expected = abi.encodeWithSelector(L_EXECUTE, hex"00", inputs, deadline);
        assertEq(U.swapCalldata(U.demoParams(), recipient, 0.01 ether, 10e6, L_FLOOR, deadline), expected);
    }

    // ----- #7.5: fingerprint of the condition tree -----

    /// Printed in docs/presets/uniswap-v3-single-hop.md. Computed here from the literal tree, so
    /// the library, the literals and the document have to agree.
    bytes32 internal constant L_DEMO_CONDITIONS_HASH =
        0x4574f484ac178d555735b2fa06c0198ada1582e10338b1203ba28f3538cc5eeb;

    function test_demoFingerprint() public pure {
        assertEq(keccak256(abi.encode(_literalTree())), L_DEMO_CONDITIONS_HASH, "literal tree");
        assertEq(U.conditionsHash(U.demoParams()), L_DEMO_CONDITIONS_HASH, "library");
    }

    /// What the fingerprint covers and what it does not.
    function test_fingerprintCoversTheTreeOnly() public pure {
        U.Params memory p = U.demoParams();
        p.budget = 1;
        p.roleKey = keccak256("another role");
        assertEq(U.conditionsHash(p), L_DEMO_CONDITIONS_HASH, "budget and role key are not in the tree");

        p = U.demoParams();
        p.floorX36 += 1;
        assertTrue(U.conditionsHash(p) != L_DEMO_CONDITIONS_HASH, "floor");
        p = U.demoParams();
        p.fee = 3000;
        assertTrue(U.conditionsHash(p) != L_DEMO_CONDITIONS_HASH, "fee");
        p = U.demoParams();
        p.tokenOut = L_CBBTC;
        assertTrue(U.conditionsHash(p) != L_DEMO_CONDITIONS_HASH, "pair");
        p = U.demoParams();
        p.allowanceKey = keccak256("another allowance");
        assertTrue(U.conditionsHash(p) != L_DEMO_CONDITIONS_HASH, "allowance key");
    }

    // ----- #7.2: the owner's transactions -----

    function test_ownerCallsEqualLiteralCalls() public pure {
        address roles = address(0x1111);
        address agent = address(0x2222);
        uint48 expiry = 1_900_000_000;
        U.OwnerCall[] memory calls = U.ownerCalls(U.demoParams(), roles, agent, expiry);
        assertEq(calls.length, 6, "six owner calls");

        assertEq(calls[0].to, L_WETH, "0 to");
        assertEq(calls[0].data, abi.encodeWithSignature("approve(address,uint256)", L_PERMIT2, uint256(L_BUDGET)));

        assertEq(calls[1].to, L_PERMIT2, "1 to");
        assertEq(
            calls[1].data,
            abi.encodeWithSignature(
                "approve(address,address,uint160,uint48)", L_WETH, L_ROUTER, uint160(L_BUDGET), expiry
            )
        );

        assertEq(calls[2].to, roles, "2 to");
        assertEq(
            calls[2].data,
            abi.encodeWithSignature(
                "setAllowance(bytes32,uint128,uint128,uint128,uint64,uint64)",
                L_ALLOWANCE_KEY,
                L_BUDGET,
                uint128(0),
                uint128(0),
                uint64(0),
                uint64(0)
            )
        );

        bytes32[] memory keys = new bytes32[](1);
        keys[0] = L_ROLE_KEY;
        bool[] memory member = new bool[](1);
        member[0] = true;
        assertEq(calls[3].to, roles, "3 to");
        assertEq(calls[3].data, abi.encodeWithSignature("scopeTarget(bytes32,address)", L_ROLE_KEY, L_ROUTER));

        // Membership is the last call (builder decision at the 7.4r gate).
        assertEq(calls[5].to, roles, "5 to");
        assertEq(calls[5].data, abi.encodeWithSignature("assignRoles(address,bytes32[],bool[])", agent, keys, member));

        assertEq(calls[4].to, roles, "4 to");
        assertEq(
            calls[4].data,
            abi.encodeWithSignature(
                "scopeFunction(bytes32,address,bytes4,(uint8,uint8,uint8,bytes)[],uint8)",
                L_ROLE_KEY,
                L_ROUTER,
                L_EXECUTE,
                _literalTree(),
                ExecutionOptions.None
            )
        );
    }

    function ownerCallsExternal(uint48 expiry) external pure returns (uint256) {
        return U.ownerCalls(U.demoParams(), address(0x1111), address(0x2222), expiry).length;
    }

    function ownerCallsForAgent(address roles, address agent) external pure returns (uint256) {
        return U.ownerCalls(U.demoParams(), roles, agent, 1_900_000_000).length;
    }

    function test_agentZeroOrRolesRejected() public {
        vm.expectRevert(bytes("agent"));
        this.ownerCallsForAgent(address(0x1111), address(0));
        vm.expectRevert(bytes("agent"));
        this.ownerCallsForAgent(address(0x1111), address(0x1111));
    }

    function test_expiryZeroRejected() public {
        vm.expectRevert(bytes("expiry"));
        this.ownerCallsExternal(0);
    }

    // ----- #7.3: parameters and validation -----

    function validateExternal(U.Params memory p) external pure {
        U.validate(p);
    }

    function conditionsExternal(U.Params memory p) external pure returns (uint256) {
        return U.conditions(p).length;
    }

    function ownerCallsFor(U.Params memory p) external pure returns (uint256) {
        return U.ownerCalls(p, address(0x1111), address(0x2222), 1_900_000_000).length;
    }

    function _expectRejected(U.Params memory p, string memory reason) internal {
        vm.expectRevert(bytes(reason));
        this.validateExternal(p);
        vm.expectRevert(bytes(reason));
        this.conditionsExternal(p);
        vm.expectRevert(bytes(reason));
        this.ownerCallsFor(p);
    }

    function test_validateAcceptsDemoParams() public view {
        this.validateExternal(U.demoParams());
    }

    function test_validateRejects() public {
        U.Params memory p = U.demoParams();
        p.floorX36 = 0;
        _expectRejected(p, "floor");

        p = U.demoParams();
        p.roleKey = bytes32(0);
        _expectRejected(p, "key");
        p = U.demoParams();
        p.allowanceKey = bytes32(0);
        _expectRejected(p, "key");

        p = U.demoParams();
        p.budget = 0;
        _expectRejected(p, "budget");

        p = U.demoParams();
        p.tokenIn = address(0);
        _expectRejected(p, "token");
        p = U.demoParams();
        p.tokenOut = address(0);
        _expectRejected(p, "token");
        p = U.demoParams();
        p.tokenOut = p.tokenIn;
        _expectRejected(p, "token");

        p = U.demoParams();
        p.fee = 0;
        _expectRejected(p, "fee");
    }

    /// Another output token changes node 8 and nothing else.
    function test_otherPairChangesOnlyThePathNode() public pure {
        U.Params memory p = U.demoParams();
        p.tokenOut = L_CBBTC;
        bytes memory cbbtcPath =
            hex"42000000000000000000000000000000000000060001f4cbB7C0000aB88B473b1f5aFd9ef808440eed33Bf";
        assertEq(cbbtcPath.length, 43);
        _checkLiteralTree(U.conditions(p), abi.encodePacked(uint256(32), uint256(43), cbbtcPath, bytes21(0)), L_FLOOR);
        assertEq(U.path(p), cbbtcPath);
    }

    /// Another fee tier and input token also only move node 8.
    function test_otherFeeAndInputChangeOnlyThePathNode() public pure {
        U.Params memory p = U.demoParams();
        p.tokenIn = L_CBBTC;
        p.fee = 3000;
        bytes memory otherPath =
            hex"cbB7C0000aB88B473b1f5aFd9ef808440eed33Bf000bb8833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
        _checkLiteralTree(U.conditions(p), abi.encodePacked(uint256(32), uint256(43), otherPath, bytes21(0)), L_FLOOR);
    }

    /// The library compares the floor exactly as given: it never rescales for token decimals.
    function test_floorIsComparedAsGiven() public pure {
        U.Params memory p = U.demoParams();
        p.floorX36 = 123_456_789;
        _checkLiteralTree(U.conditions(p), _demoPathComp(), 123_456_789);
        p.floorX36 = 1;
        _checkLiteralTree(U.conditions(p), _demoPathComp(), 1);
        p.floorX36 = type(uint256).max;
        _checkLiteralTree(U.conditions(p), _demoPathComp(), type(uint256).max);
    }
}

/// #7.3 on the fork: Roles v2.1.1 runs its Integrity checks inside scopeFunction and accepts the
/// tree for the demo pair and for a second pair.
contract UniswapPresetForkTest is SafeRolesFixture {
    function _scope(U.Params memory p) internal {
        vm.startPrank(address(safe));
        roles.scopeTarget(p.roleKey, U.ROUTER);
        roles.scopeFunction(p.roleKey, U.ROUTER, U.EXECUTE_SELECTOR, U.conditions(p), ExecutionOptions.None);
        vm.stopPrank();
    }

    function test_rolesAcceptsDemoTree() public {
        _scope(U.demoParams());
    }

    function test_rolesAcceptsTreeForAnotherPair() public {
        U.Params memory p = U.demoParams();
        p.roleKey = keccak256("bursar.test.other-pair");
        p.tokenOut = 0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf;
        p.fee = 3000;
        _scope(p);
    }
}
