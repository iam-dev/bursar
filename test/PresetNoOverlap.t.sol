// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {SafeRolesFixture} from "./utils/SafeRolesFixture.sol";
import {ParameterControlBase} from "./ParameterControls.t.sol";
import {PresetLiterals} from "./UniswapPreset.t.sol";
import {ConditionFlat, ExecutionOptions, Status} from "../src/interfaces/IRoles.sol";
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
    Verdict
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

    /// E1: every event signature used below is a topic constant in the runtime code the tests run
    /// against, so the pinned source and the deployed bytecode agree on these events.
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
    /// one allowance, the agent enabled as a module and assigned the role, one target scoped to
    /// function level, one function scoped with the twelve conditions and no execution options.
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
        _checkLog(logs[1], RolesEvents.ENABLED_MODULE, abi.encode(agent), "EnabledModule");

        bytes32[] memory keys = new bytes32[](1);
        keys[0] = L_ROLE_KEY;
        bool[] memory member = new bool[](1);
        member[0] = true;
        _checkLog(logs[2], RolesEvents.ASSIGN_ROLES, abi.encode(agent, keys, member), "AssignRoles");
        _checkLog(logs[3], RolesEvents.SCOPE_TARGET, abi.encode(L_ROLE_KEY, L_ROUTER), "ScopeTarget");
        _checkLog(
            logs[4],
            RolesEvents.SCOPE_FUNCTION,
            abi.encode(L_ROLE_KEY, L_ROUTER, L_EXECUTE, _literalTree(), ExecutionOptions.None),
            "ScopeFunction"
        );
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
        assertEq(logs[4].topics[0], RolesEvents.SCOPE_FUNCTION);
        assertTrue(
            keccak256(logs[4].data)
                != keccak256(abi.encode(L_ROLE_KEY, L_ROUTER, L_EXECUTE, _literalTree(), ExecutionOptions.None)),
            "a different tree must not equal the literal"
        );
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

    /// Empty calldata on the router is selector 0x00000000: not the permitted function.
    function test_emptyCalldataRejected() public {
        _assertRolesRejection("empty calldata", _router(""), Status.FunctionNotAllowed, none, Field.None);
    }

    /// One to three bytes cannot hold a selector. Roles stops the call before it looks at the
    /// target (PermissionChecker.sol line 122 at the pinned commit) with FunctionSignatureTooShort,
    /// on the router and on any other target, and nothing changes. It is a Roles error but not a
    /// permission condition, so it is recorded as observed and not as an expected rejection.
    function test_shortCalldataDoesNotExecute() public {
        address[2] memory targets = [L_ROUTER, L_WETH];
        bytes[3] memory datas = [bytes(hex"35"), bytes(hex"3593"), bytes(hex"359356")];
        for (uint256 t = 0; t < 2; t++) {
            for (uint256 d = 0; d < 3; d++) {
                State memory before = _state();
                RawResult memory r = _exec(_desc(targets[t], 0, datas[d], 0));
                assertFalse(r.success, "outer call must revert");
                assertEq(r.data, abi.encodePacked(K.FUNCTION_SIGNATURE_TOO_SHORT), "FunctionSignatureTooShort()");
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

    /// Applying the preset a second time adds nothing: the same four permission writes (the agent
    /// is already an enabled module), the one-off allowance back at the budget, and the positive
    /// control still passes.
    function test_reapplyLeavesOneGrant() public {
        vm.revertToState(start);
        U.OwnerCall[] memory calls = U.ownerCalls(U.demoParams(), address(roles), agent, permit2Expiry);
        vm.recordLogs();
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        Vm.Log[] memory all = vm.getRecordedLogs();
        bytes32[4] memory expected =
            [RolesEvents.SET_ALLOWANCE, RolesEvents.ASSIGN_ROLES, RolesEvents.SCOPE_TARGET, RolesEvents.SCOPE_FUNCTION];
        uint256 n;
        for (uint256 i = 0; i < all.length; i++) {
            if (all[i].emitter != address(roles)) continue;
            assertLt(n, 4, "more than four Roles logs on reapply");
            assertEq(all[i].topics[0], expected[n], "reapply log order");
            n++;
        }
        assertEq(n, 4, "four Roles logs on reapply");
        assertEq(_allowanceBalance(), L_BUDGET, "allowance is the budget");

        CallDesc memory c = _router(_encode(_positive()));
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), _exec(c), c, none, Field.None);
        assertEq(uint8(v.outcome), uint8(Outcome.AuthorizedSuccess), v.cause);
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

    /// Any amount above the budget, up to the largest word, is rejected for the allowance.
    function testFuzz_amountAboveAllowanceRejected(uint256 amountIn) public {
        amountIn = bound(amountIn, uint256(L_BUDGET) + 1, type(uint256).max);
        Swap memory s = _positive();
        s.amountIn = amountIn;
        _assertParameterRejection(
            "fuzz amount above the allowance", s, SwapLayout.AMOUNT_IN_AT, Field.AmountIn, Status.AllowanceExceeded
        );
    }

    /// Any amount within the budget is accepted by Roles and consumes exactly that amount.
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

    /// Only the owner refills. The agent cannot call setAllowance, directly or through its role;
    /// after the owner's setAllowance the next swap passes.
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
        _assertUnchanged(before);
    }
}
