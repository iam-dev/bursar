// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {SafeRolesFixture} from "./utils/SafeRolesFixture.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {IPermit2, IERC20} from "../src/interfaces/IPermit2.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";
import {RevokeMembership} from "../src/presets/RevokeMembership.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";

interface IWETH {
    function deposit() external payable;
}

/// #13.1 Revocation (approach A) on the pinned fork: the authorized swap succeeds; the owner removes
/// the agent's membership through the Safe; the revocation transaction is checked itself (F3); the
/// byte-identical swap is then rejected with the observed Roles error (F2); everything else the
/// preset configured is unchanged (F4).
contract RevocationTest is SafeRolesFixture {
    uint256 internal constant SAFE_WETH = 0.05 ether;
    uint256 internal constant AMOUNT_IN = 0.01 ether;
    uint256 internal constant MIN_OUT = 10e6;
    bytes32 internal constant ASSIGN_ROLES = keccak256("AssignRoles(address,bytes32[],bool[])");
    bytes32 internal constant EXECUTION_SUCCESS = keccak256("ExecutionSuccess(bytes32,uint256)");
    bytes32 internal constant EXECUTION_FAILURE = keccak256("ExecutionFailure(bytes32,uint256)");

    U.Params internal p;
    bytes internal swapData;

    function setUp() public override {
        super.setUp();
        p = U.demoParams();
        _applyPreset(p, uint48(block.timestamp + 30 days));
        vm.deal(address(this), SAFE_WETH);
        IWETH(A.WETH).deposit{value: SAFE_WETH}();
        IERC20(A.WETH).transfer(address(safe), SAFE_WETH);
        swapData = U.swapCalldata(p, address(safe), AMOUNT_IN, MIN_OUT, p.floorX36, block.timestamp + 1 hours);
    }

    /// Roles storage (literals.json, checked against the source in InspectorLiterals.t.sol):
    /// roles mapping at slot 4; Role.members at offset 0, Role.scopeConfig at offset 2.
    function _roleBase() internal view returns (uint256) {
        return uint256(keccak256(abi.encode(p.roleKey, uint256(4))));
    }

    function _memberWord() internal view returns (bytes32) {
        return vm.load(address(roles), keccak256(abi.encode(agent, _roleBase() + 0)));
    }

    function _scopeWord() internal view returns (bytes32) {
        bytes32 key = bytes32(abi.encodePacked(bytes20(U.ROUTER), U.EXECUTE_SELECTOR));
        return vm.load(address(roles), keccak256(abi.encode(key, _roleBase() + 2)));
    }

    /// Everything F4 says must stay: the stored condition tree (scope word and the bytes it points
    /// to), the allowance record, both owner-held approvals and the treasury balances.
    function _unchanged() internal view returns (bytes memory) {
        bytes32 scope = _scopeWord();
        address pointer = address(uint160(uint256(scope)));
        (uint128 refill, uint128 maxRefill, uint64 period, uint128 balance, uint64 ts) =
            roles.allowances(p.allowanceKey);
        (uint160 p2amount, uint48 p2expiry, uint48 p2nonce) =
            IPermit2(A.PERMIT2).allowance(address(safe), A.WETH, U.ROUTER);
        return abi.encode(
            scope,
            keccak256(pointer.code),
            abi.encode(refill, maxRefill, period, balance, ts),
            abi.encode(p2amount, p2expiry, p2nonce),
            IERC20(A.WETH).allowance(address(safe), A.PERMIT2),
            IERC20(A.WETH).balanceOf(address(safe)),
            IERC20(A.USDC).balanceOf(address(safe))
        );
    }

    function _swapFromAgent() internal returns (bool ok, bytes memory ret) {
        vm.prank(agent);
        (ok, ret) = address(roles)
            .call(
                abi.encodeWithSignature(
                    "execTransactionWithRole(address,uint256,bytes,uint8,bytes32,bool)",
                    U.ROUTER,
                    0,
                    swapData,
                    0,
                    p.roleKey,
                    true
                )
            );
    }

    function _revoke() internal returns (Vm.Log[] memory logs) {
        U.OwnerCall memory c = RevokeMembership.call(address(roles), agent, p.roleKey);
        vm.recordLogs();
        _safeCall(c.to, c.data);
        logs = vm.getRecordedLogs();
    }

    function test_revokedAgentCannotRepeatTheAuthorizedSwap() public {
        // BEFORE: the agent is a member and the swap succeeds.
        assertEq(uint256(_memberWord()), 1, "member before");
        (bool ok,) = _swapFromAgent();
        assertTrue(ok, "authorized swap before revocation");
        assertTrue(_scopeWord() != bytes32(0), "scope word located");
        assertGt(address(uint160(uint256(_scopeWord()))).code.length, 0, "condition bytes located");
        bytes memory kept = _unchanged();

        // The owner's revocation, checked itself (F3).
        Vm.Log[] memory logs = _revoke();
        bool success;
        bool assigned;
        for (uint256 i = 0; i < logs.length; i++) {
            bytes32 t0 = logs[i].topics.length > 0 ? logs[i].topics[0] : bytes32(0);
            if (logs[i].emitter == address(safe) && t0 == EXECUTION_FAILURE) fail();
            if (logs[i].emitter == address(safe) && t0 == EXECUTION_SUCCESS) success = true;
            if (logs[i].emitter == address(roles) && t0 == ASSIGN_ROLES) {
                (address module, bytes32[] memory keys, bool[] memory memberOf) =
                    abi.decode(logs[i].data, (address, bytes32[], bool[]));
                assertEq(module, agent, "event module");
                assertEq(keys.length, 1, "one role");
                assertEq(keys[0], p.roleKey, "event role key");
                assertFalse(memberOf[0], "event memberOf");
                assigned = true;
            }
        }
        assertTrue(success, "Safe ExecutionSuccess");
        assertTrue(assigned, "Roles AssignRoles");
        assertEq(uint256(_memberWord()), 0, "membership word after");
        // F2: membership is removed, module access is not (assignRoles enables, never disables).
        assertTrue(roles.isModuleEnabled(agent), "agent still an enabled module of Roles");

        // AFTER: the byte-identical swap is rejected by Roles with NoMembership (F2, observed).
        (bool ok2, bytes memory ret) = _swapFromAgent();
        assertFalse(ok2, "swap after revocation");
        assertEq(ret, abi.encodeWithSelector(K.NO_MEMBERSHIP), "observed error");
        emit log_named_bytes("observed revert data", ret);

        // F4: nothing else changed.
        assertEq(_unchanged(), kept, "configuration, approvals and balances unchanged");
    }

    /// The expectation is exact: a NotAuthorized (module access removed) or any ConditionViolation
    /// is not the result this test accepts.
    function test_revocationIsNotReportedAsAnotherRejection() public {
        _revoke();
        (bool ok, bytes memory ret) = _swapFromAgent();
        assertFalse(ok);
        assertTrue(bytes4(ret) != K.NOT_AUTHORIZED, "not NotAuthorized");
        assertTrue(bytes4(ret) != K.CONDITION_VIOLATION, "not ConditionViolation");
        assertEq(ret.length, 4, "NoMembership carries no arguments");
    }

    function test_encoderIsTheTypedAssignRolesCall() public view {
        U.OwnerCall memory c = RevokeMembership.call(address(roles), agent, p.roleKey);
        bytes32[] memory keys = new bytes32[](1);
        keys[0] = p.roleKey;
        bool[] memory m = new bool[](1);
        assertEq(c.to, address(roles));
        assertEq(c.data, abi.encodeWithSignature("assignRoles(address,bytes32[],bool[])", agent, keys, m));
    }
}
