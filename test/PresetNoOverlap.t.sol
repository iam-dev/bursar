// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {SafeRolesFixture} from "./utils/SafeRolesFixture.sol";
import {ParameterControlBase} from "./ParameterControls.t.sol";
import {PresetLiterals} from "./UniswapPreset.t.sol";
import {ExecutionOptions, Status} from "../src/interfaces/IRoles.sol";
import {SwapLayout} from "../src/presets/ExperimentalWethUsdcPreset.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";
import {
    Classifier,
    Outcome,
    ExpectKind,
    Expectation,
    CallDesc,
    Baseline,
    Field,
    RawResult,
    Verdict,
    Layer
} from "../src/sim/Classifier.sol";

/// @notice Roles v2.1.1 events, signatures read from gnosisguild/zodiac-modifier-roles at commit
/// 6ccfb2c63f35c661859467fe42c49bf879420edd (PermissionBuilder.sol lines 17 to 51, Roles.sol lines
/// 26 and 33) and gnosisguild/zodiac-core at tag v3.0.1 (interfaces/IAvatar.sol line 9). None has
/// an indexed parameter. `ExecutionOptions` is a uint8 in the ABI; `ConditionFlat` is
/// (uint8 parent, uint8 paramType, uint8 operator, bytes compValue).
library RolesEvents {
    bytes32 internal constant ALLOW_TARGET = keccak256("AllowTarget(bytes32,address,uint8)");
    bytes32 internal constant REVOKE_TARGET = keccak256("RevokeTarget(bytes32,address)");
    bytes32 internal constant SCOPE_TARGET = keccak256("ScopeTarget(bytes32,address)");
    bytes32 internal constant ALLOW_FUNCTION = keccak256("AllowFunction(bytes32,address,bytes4,uint8)");
    bytes32 internal constant REVOKE_FUNCTION = keccak256("RevokeFunction(bytes32,address,bytes4)");
    bytes32 internal constant SCOPE_FUNCTION =
        keccak256("ScopeFunction(bytes32,address,bytes4,(uint8,uint8,uint8,bytes)[],uint8)");
    bytes32 internal constant SET_ALLOWANCE = keccak256("SetAllowance(bytes32,uint128,uint128,uint128,uint64,uint64)");
    bytes32 internal constant ASSIGN_ROLES = keccak256("AssignRoles(address,bytes32[],bool[])");
    bytes32 internal constant SET_DEFAULT_ROLE = keccak256("SetDefaultRole(address,bytes32)");
    bytes32 internal constant ENABLED_MODULE = keccak256("EnabledModule(address)");
}

/// #7.4, granted permissions: what the owner's six transactions wrote into a Roles module that
/// had no grants, read from the logs the deployed mastercopy emits and compared with literals.
contract PresetGrantedTest is SafeRolesFixture, PresetLiterals {
    address internal constant L_ROLES_MASTERCOPY = 0xF2964CE6161ce0e75964Fe7927cE114cb0B283D5;

    function _contains(bytes memory code, bytes32 word) internal pure returns (bool found) {
        if (code.length < 32) return false;
        uint256 last = code.length - 32;
        assembly {
            let p := add(code, 32)
            for { let i := 0 } iszero(gt(i, last)) { i := add(i, 1) } {
                if eq(mload(add(p, i)), word) {
                    found := 1
                    break
                }
            }
        }
    }

    /// E1: the hash of every event signature used below occurs as a 32-byte word in the runtime
    /// code the tests run against. This shows topic presence only; it is not a comparison of the
    /// bytecode with a compilation of the pinned source.
    function test_eventTopicsAreInTheMastercopyCode() public view {
        bytes memory code = L_ROLES_MASTERCOPY.code;
        assertGt(code.length, 0, "mastercopy has code");
        assertTrue(_contains(code, RolesEvents.ALLOW_TARGET), "AllowTarget");
        assertTrue(_contains(code, RolesEvents.REVOKE_TARGET), "RevokeTarget");
        assertTrue(_contains(code, RolesEvents.SCOPE_TARGET), "ScopeTarget");
        assertTrue(_contains(code, RolesEvents.ALLOW_FUNCTION), "AllowFunction");
        assertTrue(_contains(code, RolesEvents.REVOKE_FUNCTION), "RevokeFunction");
        assertTrue(_contains(code, RolesEvents.SCOPE_FUNCTION), "ScopeFunction");
        assertTrue(_contains(code, RolesEvents.SET_ALLOWANCE), "SetAllowance");
        assertTrue(_contains(code, RolesEvents.ASSIGN_ROLES), "AssignRoles");
        assertTrue(_contains(code, RolesEvents.SET_DEFAULT_ROLE), "SetDefaultRole");
        assertTrue(_contains(code, RolesEvents.ENABLED_MODULE), "EnabledModule");
        // The search itself can fail: a word that is not a topic of this contract is not found.
        assertFalse(_contains(code, keccak256("NotARolesEvent(bytes32,address)")), "negative check of the search");
    }

    function _rolesLogs() internal returns (Vm.Log[] memory out) {
        Vm.Log[] memory all = vm.getRecordedLogs();
        uint256 n;
        for (uint256 i = 0; i < all.length; i++) {
            if (all[i].emitter == address(roles)) n++;
        }
        out = new Vm.Log[](n);
        n = 0;
        for (uint256 i = 0; i < all.length; i++) {
            if (all[i].emitter == address(roles)) out[n++] = all[i];
        }
    }

    function _checkLog(Vm.Log memory log, bytes32 topic, bytes memory data, string memory name) internal pure {
        assertEq(log.topics.length, 1, name);
        assertEq(log.topics[0], topic, name);
        assertEq(log.data, data, name);
    }

    /// Exactly five logs from Roles, in the order of the owner's calls, each equal to its literal:
    /// one allowance, one target scoped to function level, one function scoped with the twelve
    /// conditions and no execution options, then the agent enabled as a module and assigned the role.
    /// No AllowTarget, AllowFunction, Revoke* or SetDefaultRole.
    function test_grantedPermissionsEqualLiterals() public {
        uint48 expiry = uint48(block.timestamp + 1 days);
        U.OwnerCall[] memory calls = U.ownerCalls(U.demoParams(), address(roles), agent, expiry);

        vm.recordLogs();
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        Vm.Log[] memory logs = _rolesLogs();
        assertEq(logs.length, 5, "Roles emitted exactly five logs");

        _checkLog(
            logs[0],
            RolesEvents.SET_ALLOWANCE,
            // stored values: maxRefill 0 becomes "no cap", timestamp 0 becomes the block time
            abi.encode(L_ALLOWANCE_KEY, L_BUDGET, type(uint128).max, uint128(0), uint64(0), uint64(block.timestamp)),
            "SetAllowance"
        );
        _checkLog(logs[1], RolesEvents.SCOPE_TARGET, abi.encode(L_ROLE_KEY, L_ROUTER), "ScopeTarget");
        _checkLog(
            logs[2],
            RolesEvents.SCOPE_FUNCTION,
            abi.encode(L_ROLE_KEY, L_ROUTER, L_EXECUTE, _literalTree(), ExecutionOptions.None),
            "ScopeFunction"
        );
        _checkLog(logs[3], RolesEvents.ENABLED_MODULE, abi.encode(agent), "EnabledModule");

        bytes32[] memory keys = new bytes32[](1);
        keys[0] = L_ROLE_KEY;
        bool[] memory member = new bool[](1);
        member[0] = true;
        _checkLog(logs[4], RolesEvents.ASSIGN_ROLES, abi.encode(agent, keys, member), "AssignRoles");
    }

    /// The comparison can fail: a preset for another pair does not equal the demo literals.
    function test_grantedComparisonDetectsADifferentTree() public {
        U.Params memory p = U.demoParams();
        p.tokenOut = L_CBBTC;
        U.OwnerCall[] memory calls = U.ownerCalls(p, address(roles), agent, uint48(block.timestamp + 1 days));
        vm.recordLogs();
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        Vm.Log[] memory logs = _rolesLogs();
        assertEq(logs.length, 5);
        assertEq(logs[2].topics[0], RolesEvents.SCOPE_FUNCTION);
        assertTrue(
            keccak256(logs[2].data)
                != keccak256(abi.encode(L_ROLE_KEY, L_ROUTER, L_EXECUTE, _literalTree(), ExecutionOptions.None)),
            "a different tree must not equal the literal"
        );
    }

    /// Membership is the last of the six calls. Until it runs, the agent is not an enabled module
    /// of Roles and cannot use the role at all, however far the scoping has got.
    function test_noAgentAccessDuringApplication() public {
        U.OwnerCall[] memory calls =
            U.ownerCalls(U.demoParams(), address(roles), agent, uint48(block.timestamp + 1 days));
        bytes memory swap = U.swapCalldata(U.demoParams(), address(safe), 0.01 ether, 10e6, L_FLOOR, block.timestamp);
        for (uint256 i = 0; i < 6; i++) {
            if (i >= 2) {
                // from the first Roles call on, before each remaining call
                vm.prank(agent);
                vm.expectRevert(abi.encodeWithSignature("NotAuthorized(address)", agent));
                roles.execTransactionWithRole(L_ROUTER, 0, swap, 0, L_ROLE_KEY, true);
            }
            _safeCall(calls[i].to, calls[i].data);
        }
        assertEq(
            bytes4(calls[5].data), bytes4(keccak256("assignRoles(address,bytes32[],bool[])")), "membership is last"
        );
    }

    /// LIMIT, pinned as observed: the six calls revoke nothing. A grant the owner made for the same
    /// role key before applying the preset survives it, and the agent can use it. Here an earlier
    /// allowTarget on WETH lets the agent create a token approval after the preset is applied.
    /// The preset's own logs are still the five expected ones; only the earlier log shows the grant.
    function test_preexistingGrantSurvives() public {
        vm.recordLogs();
        _safeCall(address(roles), abi.encodeWithSignature("allowTarget(bytes32,address,uint8)", L_ROLE_KEY, L_WETH, 0));
        Vm.Log[] memory earlier = _rolesLogs();
        assertEq(earlier.length, 1);
        assertEq(earlier[0].topics[0], RolesEvents.ALLOW_TARGET, "the earlier grant is an AllowTarget log");

        U.OwnerCall[] memory calls =
            U.ownerCalls(U.demoParams(), address(roles), agent, uint48(block.timestamp + 1 days));
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        assertEq(_rolesLogs().length, 5, "the preset itself still writes five logs");

        vm.prank(agent);
        roles.execTransactionWithRole(
            L_WETH, 0, abi.encodeWithSignature("approve(address,uint256)", agent, uint256(1)), 0, L_ROLE_KEY, true
        );
        (bool ok, bytes memory ret) =
            L_WETH.staticcall(abi.encodeWithSignature("allowance(address,address)", address(safe), agent));
        assertTrue(ok);
        assertEq(abi.decode(ret, (uint256)), 1, "the earlier grant is still usable: not a property of the preset");
    }

    /// An extra unrestricted grant by the owner is visible in the logs as a sixth, different event.
    function test_extraGrantIsVisible() public {
        U.OwnerCall[] memory calls =
            U.ownerCalls(U.demoParams(), address(roles), agent, uint48(block.timestamp + 1 days));
        vm.recordLogs();
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        _safeCall(
            address(roles),
            abi.encodeWithSignature("allowFunction(bytes32,address,bytes4,uint8)", L_ROLE_KEY, L_ROUTER, L_EXECUTE, 0)
        );
        Vm.Log[] memory logs = _rolesLogs();
        assertEq(logs.length, 6, "the overlapping grant adds a log");
        assertEq(logs[5].topics[0], RolesEvents.ALLOW_FUNCTION, "and it is AllowFunction");
    }
}

/// #7.4, effective permissions on the fixture state: what a call from the agent address can
/// execute. Fuzzing samples the inputs; it is evidence, not a proof that no input passes.
contract PresetEffectiveTest is ParameterControlBase, PresetLiterals {
    Baseline internal none;

    function _decodedStatus(bytes memory revertData) internal pure returns (uint8 status) {
        require(revertData.length >= 36, "short revert data");
        assembly {
            status := mload(add(revertData, 36))
        }
    }

    /// Rejected by Roles with `status`, asserted directly on the fork (no classifier attribution).
    function _assertDirectRolesRejection(CallDesc memory c, Status status) internal {
        State memory before = _state();
        RawResult memory r = _exec(c);
        assertFalse(r.success, "outer call must revert");
        assertEq(bytes4(r.data), K.CONDITION_VIOLATION, "outer revert is ConditionViolation");
        assertEq(_decodedStatus(r.data), uint8(status), "status");
        _assertUnchanged(before);
    }

    // ----- other functions and other targets -----

    function testFuzz_otherSelectorRejected(bytes4 selector, bytes calldata args) public {
        vm.assume(selector != L_EXECUTE);
        _assertRolesRejection(
            "other selector on the router",
            _router(abi.encodePacked(selector, args)),
            Status.FunctionNotAllowed,
            none,
            Field.None
        );
    }

    /// The permitted calldata sent anywhere else is rejected too.
    function testFuzz_otherTargetRejected(address target, bool usePermittedCalldata, bytes calldata data) public {
        vm.assume(target != L_ROUTER);
        // One to three bytes are stopped earlier, with FunctionSignatureTooShort: see
        // test_shortCalldataDoesNotExecute.
        vm.assume(usePermittedCalldata || data.length == 0 || data.length >= 4);
        bytes memory d = usePermittedCalldata ? _encode(_positive()) : data;
        _assertRolesRejection("other target", _desc(target, 0, d, 0), Status.TargetAddressNotAllowed, none, Field.None);
    }

    /// E3: the router's other entry points by name. A random selector would not hit them.
    function test_routerEntryPointsRejected() public {
        bytes4[5] memory selectors = [
            bytes4(keccak256("execute(bytes,bytes[])")),
            bytes4(keccak256("uniswapV3SwapCallback(int256,int256,bytes)")),
            bytes4(keccak256("multicall(bytes[])")),
            bytes4(keccak256("supportsInterface(bytes4)")),
            bytes4(keccak256("unlockCallback(bytes)"))
        ];
        for (uint256 i = 0; i < selectors.length; i++) {
            assertTrue(selectors[i] != L_EXECUTE);
            _assertRolesRejection(
                "router entry point",
                _router(
                    abi.encodePacked(selectors[i], abi.encode(uint256(0x40), uint256(0x60), uint256(0), uint256(0)))
                ),
                Status.FunctionNotAllowed,
                none,
                Field.None
            );
        }
    }

    /// E3: the targets that matter most by name. A random address would not hit them: the Safe
    /// (modules, owners) and the Roles module itself (grants, membership, ownership, avatar).
    function test_safeAndRolesTargetsRejected() public {
        bytes32[] memory keys = new bytes32[](1);
        keys[0] = L_ROLE_KEY;
        bool[] memory member = new bool[](1);
        member[0] = true;

        bytes[2] memory safeCalls = [
            abi.encodeWithSignature("enableModule(address)", agent),
            abi.encodeWithSignature("addOwnerWithThreshold(address,uint256)", agent, uint256(1))
        ];
        for (uint256 i = 0; i < safeCalls.length; i++) {
            _assertRolesRejection(
                "Safe administration",
                _desc(address(safe), 0, safeCalls[i], 0),
                Status.TargetAddressNotAllowed,
                none,
                Field.None
            );
        }

        bytes[5] memory rolesCalls = [
            abi.encodeWithSignature("allowTarget(bytes32,address,uint8)", L_ROLE_KEY, L_WETH, 0),
            abi.encodeWithSignature("allowFunction(bytes32,address,bytes4,uint8)", L_ROLE_KEY, L_ROUTER, L_EXECUTE, 0),
            abi.encodeWithSignature("assignRoles(address,bytes32[],bool[])", address(0xB0B), keys, member),
            abi.encodeWithSignature("transferOwnership(address)", agent),
            abi.encodeWithSignature("setAvatar(address)", agent)
        ];
        for (uint256 i = 0; i < rolesCalls.length; i++) {
            _assertRolesRejection(
                "Roles administration",
                _desc(address(roles), 0, rolesCalls[i], 0),
                Status.TargetAddressNotAllowed,
                none,
                Field.None
            );
        }
    }

    /// E3: all 255 non-zero command bytes, not a sample of them.
    function test_everyNonZeroCommandRejected() public {
        Swap memory s = _positive();
        for (uint256 command = 1; command < 256; command++) {
            s.commands = abi.encodePacked(uint8(command));
            _assertDirectRolesRejection(_router(_encode(s)), Status.ParameterNotAllowed);
        }
    }

    /// Empty calldata on the router is selector 0x00000000: not the permitted function.
    function test_emptyCalldataRejected() public {
        _assertRolesRejection("empty calldata", _router(""), Status.FunctionNotAllowed, none, Field.None);
    }

    /// One to three bytes cannot hold a selector. Roles stops the call before it looks at the
    /// target (PermissionChecker.sol line 122 at the pinned commit) with FunctionSignatureTooShort,
    /// on the router and on any other target, and nothing changes. It is a Roles error but not a
    /// permission condition, so it is recorded as observed and not as an expected rejection: the
    /// classifier returns inconclusive when a Roles rejection is expected.
    function test_shortCalldataDoesNotExecute() public {
        address[2] memory targets = [L_ROUTER, L_WETH];
        bytes[3] memory datas = [bytes(hex"35"), bytes(hex"3593"), bytes(hex"359356")];
        for (uint256 t = 0; t < 2; t++) {
            for (uint256 d = 0; d < 3; d++) {
                State memory before = _state();
                RawResult memory r = _exec(_desc(targets[t], 0, datas[d], 0));
                assertFalse(r.success, "outer call must revert");
                assertEq(r.data, abi.encodePacked(K.FUNCTION_SIGNATURE_TOO_SHORT), "FunctionSignatureTooShort()");
                CallDesc memory c = _desc(targets[t], 0, datas[d], 0);
                Verdict memory v =
                    Classifier.classify(_rolesExpectation(Status.FunctionNotAllowed), r, c, none, Field.None);
                assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive), "classified as inconclusive");
                _assertUnchanged(before);
            }
        }
    }

    // ----- approvals -----

    /// Ten ways to create or widen an approval. Nine are other targets; the tenth is the router's
    /// own PERMIT2_PERMIT command (0x0a) on the permitted function.
    function test_approvalFamilyRejected() public {
        address[2] memory tokens = [L_WETH, L_USDC];
        for (uint256 i = 0; i < 2; i++) {
            _assertRolesRejection(
                "token approve",
                _desc(tokens[i], 0, abi.encodeWithSignature("approve(address,uint256)", agent, type(uint256).max), 0),
                Status.TargetAddressNotAllowed,
                none,
                Field.None
            );
            _assertRolesRejection(
                "token increaseAllowance",
                _desc(
                    tokens[i],
                    0,
                    abi.encodeWithSignature("increaseAllowance(address,uint256)", agent, type(uint256).max),
                    0
                ),
                Status.TargetAddressNotAllowed,
                none,
                Field.None
            );
            _assertRolesRejection(
                "token permit",
                _desc(
                    tokens[i],
                    0,
                    abi.encodeWithSignature(
                        "permit(address,address,uint256,uint256,uint8,bytes32,bytes32)",
                        address(safe),
                        agent,
                        type(uint256).max,
                        type(uint256).max,
                        uint8(27),
                        bytes32(uint256(1)),
                        bytes32(uint256(1))
                    ),
                    0
                ),
                Status.TargetAddressNotAllowed,
                none,
                Field.None
            );
        }

        _assertRolesRejection(
            "Permit2 approve",
            _desc(
                L_PERMIT2,
                0,
                abi.encodeWithSignature(
                    "approve(address,address,uint160,uint48)", L_WETH, agent, type(uint160).max, type(uint48).max
                ),
                0
            ),
            Status.TargetAddressNotAllowed,
            none,
            Field.None
        );
        _assertRolesRejection(
            "Permit2 permit",
            _desc(
                L_PERMIT2,
                0,
                abi.encodePacked(
                    bytes4(keccak256("permit(address,((address,uint160,uint48,uint48),address,uint256),bytes)")),
                    abi.encode(address(safe), L_WETH, type(uint160).max, type(uint48).max, uint48(0), agent)
                ),
                0
            ),
            Status.TargetAddressNotAllowed,
            none,
            Field.None
        );
        _assertRolesRejection(
            "Permit2 lockdown",
            _desc(L_PERMIT2, 0, abi.encodePacked(bytes4(keccak256("lockdown((address,address)[])"))), 0),
            Status.TargetAddressNotAllowed,
            none,
            Field.None
        );

        Swap memory s = _positive();
        s.commands = hex"0a"; // PERMIT2_PERMIT
        _assertParameterRejection(
            "router PERMIT2_PERMIT command", s, SwapLayout.COMMANDS_AT, Field.Commands, Status.ParameterNotAllowed
        );
    }

    // ----- the permitted function with forbidden parameters (amendment 3) -----

    function testFuzz_recipientNotSafeRejected(address recipient) public {
        vm.assume(recipient != address(safe));
        Swap memory s = _positive();
        s.recipient = recipient;
        _assertParameterRejection(
            "fuzz recipient", s, SwapLayout.RECIPIENT_AT, Field.Recipient, Status.ParameterNotAllowed
        );
    }

    function testFuzz_otherInputTokenRejected(address token) public {
        vm.assume(token != L_WETH);
        Swap memory s = _positive();
        s.tokenIn = token;
        bytes memory data = _encode(s);
        assertEq(_pathFee(data), 500, "fee unchanged");
        assertEq(_pathOutLead(data), bytes9(bytes20(L_USDC)), "output token unchanged");
        _assertParameterRejection(
            "fuzz input token", s, SwapLayout.PATH_HEAD_AT, Field.PathHead, Status.ParameterNotAllowed
        );
    }

    function testFuzz_otherFeeRejected(uint24 fee) public {
        vm.assume(fee != 500);
        _assertFeeRejected(fee);
    }

    function _assertFeeRejected(uint24 fee) internal {
        Swap memory s = _positive();
        s.fee = fee;
        bytes memory data = _encode(s);
        assertEq(_pathTokenIn(data), L_WETH, "input token unchanged");
        assertEq(_pathOutLead(data), bytes9(bytes20(L_USDC)), "output token unchanged");
        _assertParameterRejection("fee", s, SwapLayout.PATH_HEAD_AT, Field.PathHead, Status.ParameterNotAllowed);
    }

    /// E3: the fee tier at its edges.
    function test_feeBoundaries() public {
        _assertFeeRejected(0);
        _assertFeeRejected(499);
        _assertFeeRejected(501);
        _assertFeeRejected(type(uint24).max);
    }

    /// The output token spans two calldata words, so the single-word differential does not apply:
    /// asserted directly on the fork, as #6 C6. The classifier is not asked.
    function testFuzz_otherOutputTokenRejected(address token) public {
        vm.assume(token != L_USDC);
        Swap memory s = _positive();
        s.tokenOut = token;
        _assertDirectRolesRejection(_router(_encode(s)), Status.ParameterNotAllowed);
    }

    function testFuzz_otherCommandRejected(uint8 command) public {
        vm.assume(command != 0x00);
        Swap memory s = _positive();
        s.commands = abi.encodePacked(command);
        _assertParameterRejection("fuzz command", s, SwapLayout.COMMANDS_AT, Field.Commands, Status.ParameterNotAllowed);
    }

    function testFuzz_floorBelowOwnerFloorRejected(uint256 floor) public {
        floor = bound(floor, 0, L_FLOOR - 1);
        Swap memory s = _positive();
        s.hopFloor = floor;
        _assertParameterRejection(
            "fuzz floor", s, SwapLayout.HOP_FLOOR_AT, Field.HopFloor, Status.ParameterLessThanAllowed
        );
    }

    /// Applying the preset again after a swap: Roles logs the same four permission writes with
    /// the same values (the agent is already an enabled module), the one-off allowance and both
    /// approvals are back at the budget, and the positive control passes. Observed for one
    /// reapplication with the demo parameters.
    function test_reapplyRewritesTheSameGrantsAndRestoresTheBudget() public {
        vm.revertToState(start);
        CallDesc memory c = _router(_encode(_positive()));
        _exec(c);
        assertEq(_allowanceBalance(), L_BUDGET - AMOUNT_IN, "the first swap consumed the allowance");
        assertEq(_state().erc20ToPermit2, L_BUDGET - AMOUNT_IN, "and the ERC-20 approval");
        assertEq(_state().permit2ToRouter, L_BUDGET - AMOUNT_IN, "and the Permit2 approval");

        U.OwnerCall[] memory calls = U.ownerCalls(U.demoParams(), address(roles), agent, permit2Expiry);
        vm.recordLogs();
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        Vm.Log[] memory all = vm.getRecordedLogs();

        bytes32[] memory keys = new bytes32[](1);
        keys[0] = L_ROLE_KEY;
        bool[] memory member = new bool[](1);
        member[0] = true;
        bytes32[4] memory topics =
            [RolesEvents.SET_ALLOWANCE, RolesEvents.SCOPE_TARGET, RolesEvents.SCOPE_FUNCTION, RolesEvents.ASSIGN_ROLES];
        bytes[4] memory datas = [
            abi.encode(L_ALLOWANCE_KEY, L_BUDGET, type(uint128).max, uint128(0), uint64(0), uint64(block.timestamp)),
            abi.encode(L_ROLE_KEY, L_ROUTER),
            abi.encode(L_ROLE_KEY, L_ROUTER, L_EXECUTE, _literalTree(), ExecutionOptions.None),
            abi.encode(agent, keys, member)
        ];
        uint256 n;
        for (uint256 i = 0; i < all.length; i++) {
            if (all[i].emitter != address(roles)) continue;
            assertLt(n, 4, "more than four Roles logs on reapply");
            assertEq(all[i].topics.length, 1);
            assertEq(all[i].topics[0], topics[n], "reapply log order");
            assertEq(all[i].data, datas[n], "reapply log data");
            n++;
        }
        assertEq(n, 4, "four Roles logs on reapply");
        assertEq(_allowanceBalance(), L_BUDGET, "allowance is the budget again");
        assertEq(_state().erc20ToPermit2, L_BUDGET, "ERC-20 approval is the budget again");
        assertEq(_state().permit2ToRouter, L_BUDGET, "Permit2 approval is the budget again");

        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), _exec(c), c, none, Field.None);
        assertEq(uint8(v.outcome), uint8(Outcome.AuthorizedSuccess), v.cause);
    }

    /// On the preset's own state (approvals capped at the budget), a new allowance alone does not
    /// restore spending after the budget is spent: Roles allows the swap and it fails downstream
    /// for the missing approvals. Recorded as observed. Applying the six calls again restores it.
    function test_refillOnPresetStateNeedsTheApprovalsToo() public {
        vm.revertToState(start);
        Swap memory s = _positive();
        s.amountIn = L_BUDGET;
        _exec(_router(_encode(s)));
        assertEq(_allowanceBalance(), 0, "budget spent");
        assertEq(_state().erc20ToPermit2, 0, "ERC-20 approval spent");
        assertEq(_state().permit2ToRouter, 0, "Permit2 approval spent");

        _safeCall(
            address(roles),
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
        State memory before = _state();
        CallDesc memory c = _router(_encode(_positive()));
        RawResult memory r = _exec(c);
        assertTrue(r.success, "Roles allowed the call (no outer revert)");
        (bool inner,) = abi.decode(r.data, (bool, bytes));
        assertFalse(inner, "the swap itself failed downstream");
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, c, none, Field.None);
        assertTrue(uint8(v.outcome) != uint8(Outcome.AuthorizedSuccess), "not an authorized success");
        assertEq(uint8(v.layer), uint8(Layer.Downstream), "failed after Roles");
        assertEq(v.decoded.selector, K.INSUFFICIENT_ALLOWANCE, "Permit2 InsufficientAllowance");
        emit log_named_string("allowance refilled, approvals spent", v.cause);
        _assertUnchanged(before);

        U.OwnerCall[] memory calls = U.ownerCalls(U.demoParams(), address(roles), agent, permit2Expiry);
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        r = _exec(c);
        v = Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, c, none, Field.None);
        assertEq(uint8(v.outcome), uint8(Outcome.AuthorizedSuccess), v.cause);
    }

    /// After the Permit2 expiry the owner chose, Roles still allows the swap (the expiry is not a
    /// Roles condition) and it fails downstream in Permit2 with AllowanceExpired. Nothing changes.
    /// A past or short expiry is the owner's responsibility.
    function test_afterPermit2ExpiryTheSwapFailsDownstream() public {
        vm.revertToState(start);
        vm.warp(uint256(permit2Expiry) + 1);
        State memory before = _state();
        deadline = block.timestamp + 600;
        CallDesc memory c = _router(_encode(_positive()));
        RawResult memory r = _exec(c);
        assertTrue(r.success, "Roles allowed the call (no outer revert)");
        (bool inner,) = abi.decode(r.data, (bool, bytes));
        assertFalse(inner, "the swap itself failed downstream");
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, c, none, Field.None);
        assertEq(uint8(v.layer), uint8(Layer.Downstream), "failed after Roles");
        assertEq(v.decoded.selector, K.ALLOWANCE_EXPIRED, "Permit2 AllowanceExpired");
        _assertUnchanged(before);
    }
}

/// #7.4 / E3, allowance lifecycle. As in #6 group B, the owner has raised the ERC-20 and Permit2
/// approvals to the Safe's whole WETH balance, so the Roles allowance is the only cap that binds.
/// Periodic refill is #8.
contract PresetAllowanceTest is ParameterControlBase, PresetLiterals {
    uint256 internal constant RAISED = 1 ether;
    Baseline internal none;

    function _prepareState() internal override {
        _safeCall(L_WETH, abi.encodeWithSignature("approve(address,uint256)", L_PERMIT2, RAISED));
        _safeCall(
            L_PERMIT2,
            abi.encodeWithSignature(
                "approve(address,address,uint160,uint48)", L_WETH, L_ROUTER, uint160(RAISED), permit2Expiry
            )
        );
    }

    function _stateName() internal pure override returns (string memory) {
        return "fixture + approvals raised to 1 WETH";
    }

    function _swap(uint256 amountIn) internal returns (RawResult memory r, CallDesc memory c) {
        Swap memory s = _positive();
        s.amountIn = amountIn;
        c = _router(_encode(s));
        r = _exec(c);
    }

    function _assertSucceeds(uint256 amountIn) internal {
        (RawResult memory r, CallDesc memory c) = _swap(amountIn);
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, c, none, Field.None);
        assertEq(uint8(v.outcome), uint8(Outcome.AuthorizedSuccess), v.cause);
    }

    function _assertAllowanceExceeded(uint256 amountIn) internal {
        State memory before = _state();
        assertGe(before.safeWeth, amountIn, "Safe balance covers the amount");
        assertGe(before.erc20ToPermit2, amountIn, "ERC-20 approval covers the amount");
        assertGe(before.permit2ToRouter, amountIn, "Permit2 approval covers the amount");
        (RawResult memory r,) = _swap(amountIn);
        assertFalse(r.success, "outer call must revert");
        assertEq(
            r.data,
            abi.encodeWithSignature(
                "ConditionViolation(uint8,bytes32)", uint8(Status.AllowanceExceeded), L_ALLOWANCE_KEY
            ),
            "ConditionViolation(AllowanceExceeded, allowance key)"
        );
        _assertUnchanged(before);
    }

    /// Sampled amounts above the budget, up to the largest word, are rejected for the allowance.
    /// Fixed edges: budget + 1 wei and the sentinel (#6 B4, B5), exhaustion below.
    function testFuzz_amountAboveAllowanceRejected(uint256 amountIn) public {
        amountIn = bound(amountIn, uint256(L_BUDGET) + 1, type(uint256).max);
        Swap memory s = _positive();
        s.amountIn = amountIn;
        _assertParameterRejection(
            "fuzz amount above the allowance", s, SwapLayout.AMOUNT_IN_AT, Field.AmountIn, Status.AllowanceExceeded
        );
    }

    /// Sampled amounts from 0.01 WETH up to the budget are accepted by Roles and consume exactly
    /// that amount. Amounts below 0.01 WETH are not sampled here.
    function testFuzz_amountWithinAllowanceConsumesExactly(uint256 amountIn) public {
        vm.revertToState(start);
        // Below this the swap output would not clear the minimum output of the control.
        amountIn = bound(amountIn, 0.01 ether, L_BUDGET);
        _assertSucceeds(amountIn);
        assertEq(_allowanceBalance(), L_BUDGET - amountIn, "allowance consumed exactly");
        assertEq(_state().safeWeth, SAFE_WETH - amountIn, "Safe paid exactly the input");
    }

    /// After the whole budget is spent, one more wei is rejected for the allowance.
    function test_allowanceExhaustedThenOneWei() public {
        vm.revertToState(start);
        _assertSucceeds(L_BUDGET);
        assertEq(_allowanceBalance(), 0, "budget spent");
        _assertAllowanceExceeded(1);
        _assertAllowanceExceeded(AMOUNT_IN);
    }

    /// Two ways for the agent to refill were tried and both fail: calling setAllowance directly
    /// and through its role. After the owner's setAllowance the next swap passes in this state,
    /// where the approvals were raised beforehand; on the preset's own state the approvals are
    /// needed too (PresetEffectiveTest.test_refillOnPresetStateNeedsTheApprovalsToo).
    function test_ownerRefillRestoresTheBudget() public {
        vm.revertToState(start);
        _assertSucceeds(L_BUDGET);
        _assertAllowanceExceeded(AMOUNT_IN);

        bytes memory refill = abi.encodeWithSignature(
            "setAllowance(bytes32,uint128,uint128,uint128,uint64,uint64)",
            L_ALLOWANCE_KEY,
            L_BUDGET,
            uint128(0),
            uint128(0),
            uint64(0),
            uint64(0)
        );
        vm.prank(agent);
        (bool direct,) = address(roles).call(refill);
        assertFalse(direct, "the agent is not the owner of Roles");
        assertEq(_allowanceBalance(), 0, "still spent");
        _assertRolesRejection(
            "setAllowance through the role",
            _desc(address(roles), 0, refill, 0),
            Status.TargetAddressNotAllowed,
            none,
            Field.None
        );
        assertEq(_allowanceBalance(), 0, "still spent");

        _safeCall(address(roles), refill);
        assertEq(_allowanceBalance(), L_BUDGET, "owner refilled");
        _assertSucceeds(AMOUNT_IN);
        assertEq(_allowanceBalance(), L_BUDGET - AMOUNT_IN);
    }

    /// Zero input, recorded as observed, never as an expected rejection.
    function test_amountZero() public {
        vm.revertToState(start);
        State memory before = _state();
        (RawResult memory r, CallDesc memory c) = _swap(0);
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, c, none, Field.None);
        emit log_named_string("amountIn = 0", v.cause);
        emit log_named_uint("  outer call succeeded (1 = yes)", r.success ? 1 : 0);
        emit log_named_bytes("  data", r.data);
        assertTrue(uint8(v.outcome) != uint8(Outcome.AuthorizedSuccess), "a zero swap is not an authorized success");
        // Pinned as observed at the fork block: Roles allows it (no outer revert, nothing consumed)
        // and the pool rejects a zero amount with Error("AS").
        assertTrue(r.success, "Roles allowed the call");
        (bool inner, bytes memory ret) = abi.decode(r.data, (bool, bytes));
        assertFalse(inner, "the inner call failed");
        assertEq(ret, abi.encodeWithSignature("Error(string)", "AS"), "pool: amount specified is zero");
        _assertUnchanged(before);
    }
}

/// #7 gate condition: the signed-module relay. zodiac-core lets anyone submit a Roles call that
/// carries, appended to the calldata, a salt and a signature of an enabled module (source read at
/// zodiac-core v3.0.1: core/Modifier.sol `moduleOnly` and `sentOrSignedByModule`,
/// signature/SignatureChecker.sol; Roles PermissionChecker.sol lines 21 to 37 at the pinned commit
/// take the member from `sentOrSignedByModule()` and then run the same `_transaction` checks).
/// These tests run that path against the deployed mastercopy: a relayed call signed by the agent
/// meets the same membership, permission and allowance checks as a call sent by the agent.
/// Only the ECDSA form is exercised; the agent is an externally owned account, so the contract
/// signature (ERC-1271) form is not reachable for it.
contract PresetSignedRelayTest is ParameterControlBase, PresetLiterals {
    // SignatureChecker.sol, v3.0.1
    bytes32 internal constant DOMAIN_SEPARATOR_TYPEHASH =
        keccak256("EIP712Domain(uint256 chainId,address verifyingContract)");
    bytes32 internal constant MODULE_TX_TYPEHASH = keccak256("ModuleTx(bytes data,bytes32 salt)");

    uint256 internal agentKey;
    address internal relayer;

    function setUp() public override {
        super.setUp();
        (address a, uint256 k) = makeAddrAndKey("agent");
        assertEq(a, agent, "the fixture's agent is the address of this key");
        agentKey = k;
        relayer = makeAddr("relayer");
        start = vm.snapshotState();
    }

    function _moduleTxHash(bytes memory data, bytes32 salt) internal view returns (bytes32) {
        bytes32 domain = keccak256(abi.encode(DOMAIN_SEPARATOR_TYPEHASH, block.chainid, address(roles)));
        return keccak256(
            abi.encodePacked(
                bytes1(0x19), bytes1(0x01), domain, keccak256(abi.encode(MODULE_TX_TYPEHASH, keccak256(data), salt))
            )
        );
    }

    /// execTransactionWithRoleReturnData(..., shouldRevert = false) ‖ salt ‖ r ‖ s ‖ v
    function _signed(CallDesc memory c, uint256 key, bytes32 salt) internal view returns (bytes memory, bytes32) {
        bytes memory data = abi.encodeWithSignature(
            "execTransactionWithRoleReturnData(address,uint256,bytes,uint8,bytes32,bool)",
            c.target,
            c.value,
            c.data,
            c.operation,
            L_ROLE_KEY,
            false
        );
        bytes32 hash = _moduleTxHash(data, salt);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, hash);
        return (abi.encodePacked(data, salt, r, s, v), hash);
    }

    function _relay(bytes memory signed) internal returns (RawResult memory r) {
        vm.prank(relayer);
        (r.success, r.data) = address(roles).call(signed);
    }

    function test_relayerAloneIsNotAuthorized() public {
        CallDesc memory c = _router(_encode(_positive()));
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSignature("NotAuthorized(address)", relayer));
        roles.execTransactionWithRoleReturnData(c.target, c.value, c.data, c.operation, L_ROLE_KEY, false);
    }

    /// The permitted swap, signed by the agent and submitted by someone else, executes and uses
    /// the allowance exactly like the direct call. The same signed bytes cannot be used twice.
    function test_signedPositiveExecutesOnceWithinTheAllowance() public {
        vm.revertToState(start);
        CallDesc memory c = _router(_encode(_positive()));
        (bytes memory signed, bytes32 hash) = _signed(c, agentKey, bytes32(uint256(1)));
        State memory before = _state();

        RawResult memory r = _relay(signed);
        Verdict memory v;
        {
            Baseline memory none;
            v = Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, c, none, Field.None);
        }
        assertEq(uint8(v.outcome), uint8(Outcome.AuthorizedSuccess), v.cause);
        State memory afterSwap = _state();
        assertEq(afterSwap.rolesAllowance, L_BUDGET - AMOUNT_IN, "allowance consumed as in the direct call");
        assertEq(afterSwap.safeWeth, before.safeWeth - AMOUNT_IN, "Safe paid the input");
        assertGt(afterSwap.safeUsdc, before.safeUsdc, "Safe received the output");
        assertEq(afterSwap.agentUsdc, 0, "agent received nothing");

        r = _relay(signed);
        assertFalse(r.success, "replay must revert");
        assertEq(r.data, abi.encodeWithSignature("HashAlreadyConsumed(bytes32)", hash), "HashAlreadyConsumed");
        _assertUnchanged(afterSwap);
    }

    function _assertSignedRejection(CallDesc memory c, Status status, bytes32 info) internal {
        (bytes memory signed,) = _signed(c, agentKey, bytes32(uint256(2)));
        State memory before = _state();
        RawResult memory r = _relay(signed);
        assertFalse(r.success, "outer call must revert");
        assertEq(
            r.data, abi.encodeWithSignature("ConditionViolation(uint8,bytes32)", uint8(status), info), "Roles status"
        );
        _assertUnchanged(before);
    }

    /// Controls of each kind, signed by the agent and relayed: the same Roles rejections.
    function test_signedControlsRejectedLikeDirectCalls() public {
        vm.revertToState(start);
        Swap memory s = _positive();
        s.recipient = agent;
        _assertSignedRejection(_router(_encode(s)), Status.ParameterNotAllowed, bytes32(0));

        s = _positive();
        s.amountIn = uint256(L_BUDGET) + 1;
        _assertSignedRejection(_router(_encode(s)), Status.AllowanceExceeded, L_ALLOWANCE_KEY);

        s = _positive();
        s.commands = hex"0a";
        _assertSignedRejection(_router(_encode(s)), Status.ParameterNotAllowed, bytes32(0));

        _assertSignedRejection(
            _desc(L_WETH, 0, abi.encodeWithSignature("approve(address,uint256)", agent, type(uint256).max), 0),
            Status.TargetAddressNotAllowed,
            bytes32(0)
        );
        _assertSignedRejection(
            _desc(L_WETH, 0, abi.encodeWithSignature("transfer(address,uint256)", agent, AMOUNT_IN), 0),
            Status.TargetAddressNotAllowed,
            bytes32(0)
        );
        _assertSignedRejection(
            _router(abi.encodeWithSignature("execute(bytes,bytes[])", hex"00", new bytes[](0))),
            Status.FunctionNotAllowed,
            bytes32(bytes4(keccak256("execute(bytes,bytes[])")))
        );
        _assertSignedRejection(_desc(L_ROUTER, 0, _encode(_positive()), 1), Status.DelegateCallNotAllowed, bytes32(0));
    }

    /// A signature by a key that is not an enabled module gives the relayer nothing.
    function test_signedByAStrangerIsNotAuthorized() public {
        vm.revertToState(start);
        (, uint256 strangerKey) = makeAddrAndKey("stranger");
        (bytes memory signed,) = _signed(_router(_encode(_positive())), strangerKey, bytes32(uint256(3)));
        State memory before = _state();
        RawResult memory r = _relay(signed);
        assertFalse(r.success);
        assertEq(r.data, abi.encodeWithSignature("NotAuthorized(address)", relayer), "NotAuthorized(relayer)");
        _assertUnchanged(before);
    }

    /// A relayer cannot alter what the agent signed: changing the recipient word of a signed
    /// permitted swap makes the signature recover to another address, which is not a module.
    function test_tamperedSignedCallIsNotAuthorized() public {
        vm.revertToState(start);
        bytes memory inner = _encode(_positive());
        (bytes memory signed,) = _signed(_router(inner), agentKey, bytes32(uint256(4)));

        // Locate the inner calldata inside the signed bytes and overwrite the recipient word.
        uint256 innerAt = signed.length - (32 + 65) - (((inner.length + 31) / 32) * 32);
        uint256 at = innerAt + SwapLayout.RECIPIENT_AT;
        assertEq(_word(signed, at), uint256(uint160(address(safe))), "recipient word located");
        address thief = relayer;
        assembly {
            mstore(add(add(signed, 32), at), thief)
        }
        assertEq(_word(signed, at), uint256(uint160(relayer)), "recipient word overwritten");

        State memory before = _state();
        RawResult memory r = _relay(signed);
        assertFalse(r.success);
        assertEq(r.data, abi.encodeWithSignature("NotAuthorized(address)", relayer), "NotAuthorized(relayer)");
        _assertUnchanged(before);
    }
}
