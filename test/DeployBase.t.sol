// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Vm} from "forge-std/Vm.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {ISafe} from "../src/interfaces/ISafe.sol";
import {IRoles, ExecutionOptions} from "../src/interfaces/IRoles.sol";
import {IERC20} from "../src/interfaces/IPermit2.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";
import {DeployPlan as P, DeployChecks, IDeployReads} from "../script/DeployPlan.sol";
import {PresetLiterals} from "./UniswapPreset.t.sol";

/// #9.1 The deployment plan and its checks, on the pinned Base fork. The eleven calls are sent
/// exactly as the plan lists them (target, value, calldata, gas limit), from the owner address.
/// Nothing here touches a public network.
contract DeployBaseTest is DeployChecks, PresetLiterals {
    bytes32 internal constant EXECUTION_SUCCESS = keccak256("ExecutionSuccess(bytes32,uint256)");

    P.Inputs internal inp;
    address internal safe;
    address internal roles;

    function setUp() public {
        vm.createSelectFork("base", A.FORK_BLOCK);
        inp = P.Inputs({
            owner: makeAddr("deploy owner"),
            agent: makeAddr("deploy agent"),
            safeSaltNonce: 9,
            moduleSaltNonce: 9,
            permit2Expiry: uint48(block.timestamp + 30 days),
            fundingWei: 0.03 ether,
            maxFeePerGas: 1 gwei
        });
        vm.deal(inp.owner, 1 ether);
        safe = P.predictSafe(inp);
        roles = P.predictRoles(inp, safe);
    }

    // ---- helpers ----

    function _send(P.Tx memory t) internal returns (bool ok, uint256 gasUsed) {
        vm.prank(inp.owner);
        uint256 g = gasleft();
        (ok,) = t.to.call{value: t.value, gas: t.gasLimit}(t.data);
        gasUsed = g - gasleft();
    }

    /// Sends steps `from`..`to` (1-based, inclusive) and runs the state check after each.
    function _run(uint256 from, uint256 to) internal {
        P.Tx[] memory t = P.txs(inp);
        for (uint256 s = from; s <= to; s++) {
            (bool ok,) = _send(t[s - 1]);
            require(ok, "plan transaction reverted");
            this.checkAfter(inp, s);
        }
    }

    function _rolesLogs(Vm.Log[] memory all) internal view returns (EvLog[] memory out) {
        uint256 n;
        for (uint256 k = 0; k < all.length; k++) {
            if (all[k].emitter == roles) n++;
        }
        out = new EvLog[](n);
        n = 0;
        for (uint256 k = 0; k < all.length; k++) {
            if (all[k].emitter == roles) out[n++] = EvLog(all[k].topics, all[k].data);
        }
    }

    function _concat(EvLog[] memory a, EvLog[] memory b) internal pure returns (EvLog[] memory out) {
        out = new EvLog[](a.length + b.length);
        for (uint256 k = 0; k < a.length; k++) {
            out[k] = a[k];
        }
        for (uint256 k = 0; k < b.length; k++) {
            out[a.length + k] = b[k];
        }
    }

    function _ownerSafeCall(address to, bytes memory data) internal {
        vm.prank(inp.owner);
        (bool ok,) = safe.call(P.safeTx(inp.owner, to, data));
        require(ok, "owner Safe call");
    }

    // ---- the plan ----

    function test_dependenciesMatchTheirFingerprintsAtThePinnedBlock() public view {
        checkDependencies();
        assertEq(fingerprints().length, 12);
    }

    function test_preChecksPassOnAFreshPlan() public view {
        preChecks(inp);
        assertGt(spotPriceX36(), L_FLOOR, "spot price above the floor at the pinned block");
    }

    function test_planHasElevenCallsInOrderWithMembershipBeforeFundsOnly() public view {
        P.Tx[] memory t = P.txs(inp);
        assertEq(t.length, 11);
        assertEq(t[0].to, A.SAFE_PROXY_FACTORY);
        assertEq(t[1].to, A.MODULE_PROXY_FACTORY);
        U.OwnerCall[] memory calls = U.ownerCalls(U.demoParams(), roles, inp.agent, inp.permit2Expiry);
        for (uint256 k = 0; k < 6; k++) {
            assertEq(t[3 + k].to, safe);
            assertEq(t[3 + k].data, P.safeTx(inp.owner, calls[k].to, calls[k].data), "owner call order");
        }
        // The last owner call is the membership; only the two funding transactions follow it.
        assertEq(bytes4(calls[5].data), IRoles.assignRoles.selector);
        assertEq(t[9].to, A.WETH);
        assertEq(t[9].value, inp.fundingWei);
        assertEq(t[10].data, abi.encodeCall(IERC20.transfer, (safe, inp.fundingWei)));
        for (uint256 k = 0; k < 11; k++) {
            if (k != 9) assertEq(t[k].value, 0);
        }
    }

    /// The whole plan: every transaction succeeds within its gas limit, each Safe transaction
    /// emits ExecutionSuccess from the Safe, the state check passes after every step, the Roles
    /// logs are exactly the expected ones before and after membership, and the granting logs equal
    /// the literals of #7.
    function test_planProducesTheExpectedStateAndLogs() public {
        P.Tx[] memory t = P.txs(inp);
        EvLog[] memory seen = new EvLog[](0);
        for (uint256 s = 1; s <= 11; s++) {
            vm.recordLogs();
            (bool ok, uint256 gasUsed) = _send(t[s - 1]);
            assertTrue(ok, "transaction succeeded");
            assertLt(gasUsed * 3, t[s - 1].gasLimit * 2, "gas used is under two thirds of the limit");
            Vm.Log[] memory all = vm.getRecordedLogs();
            if (s >= 3 && s <= 9) {
                bool success;
                for (uint256 k = 0; k < all.length; k++) {
                    if (all[k].emitter == safe && all[k].topics[0] == EXECUTION_SUCCESS) success = true;
                }
                assertTrue(success, "ExecutionSuccess from the Safe");
            }
            seen = _concat(seen, _rolesLogs(all));
            this.checkAfter(inp, s);
            if (s == 8) this.checkRolesLogs(inp, seen, false);
            if (s == 9) this.checkRolesLogs(inp, seen, true);
        }
        assertEq(safe, address(ISafe(safe)), "Safe at the predicted address");
        assertEq(IERC20(A.WETH).balanceOf(safe), 0.03 ether);
        assertEq(IERC20(A.WETH).balanceOf(inp.owner), 0);

        // The granting logs against the #7 literals, independent of the preset library.
        (,,,, uint64 ts) = IRoles(roles).allowances(L_ALLOWANCE_KEY);
        assertEq(seen[3].data, abi.encode(L_ALLOWANCE_KEY, L_BUDGET, type(uint128).max, uint128(0), uint64(0), ts));
        assertEq(seen[4].data, abi.encode(L_ROLE_KEY, L_ROUTER));
        assertEq(seen[5].data, abi.encode(L_ROLE_KEY, L_ROUTER, L_EXECUTE, _literalTree(), ExecutionOptions.None));
    }

    /// The 0.01 WETH positive control through the deployed role: the agent's swap executes, the
    /// Safe receives USDC, and the allowance and approvals go down by the input.
    function test_positiveControlThroughTheDeployedRole() public {
        _run(1, 11);
        uint256 amountIn = 0.01 ether;
        bytes memory data = U.swapCalldata(U.demoParams(), safe, amountIn, 10e6, L_FLOOR, block.timestamp + 1 hours);
        vm.prank(inp.agent);
        bool ok = IRoles(roles).execTransactionWithRole(L_ROUTER, 0, data, 0, L_ROLE_KEY, true);
        assertTrue(ok);
        uint256 usdc = IERC20(A.USDC).balanceOf(safe);
        assertGt(usdc, 10e6, "USDC received above the floor amount");
        assertEq(IERC20(A.WETH).balanceOf(safe), 0.02 ether);
        (,,, uint128 balance,) = IRoles(roles).allowances(L_ALLOWANCE_KEY);
        assertEq(balance, L_BUDGET - amountIn);
        emit log_named_decimal_uint("USDC received for 0.01 WETH at the pinned block", usdc, 6);
    }

    // ---- the manifest hash ----

    function test_hashChangesWithEveryInput() public {
        bytes32 h = P.hash(inp, "commit");
        assertEq(P.hash(inp, "commit"), h, "deterministic");
        assertNotEq(P.hash(inp, "other commit"), h);
        P.Inputs memory m = inp;
        m.owner = makeAddr("x");
        assertNotEq(P.hash(m, "commit"), h, "owner");
        m = inp;
        m.agent = makeAddr("y");
        assertNotEq(P.hash(m, "commit"), h, "agent");
        m = inp;
        m.safeSaltNonce++;
        assertNotEq(P.hash(m, "commit"), h, "Safe salt");
        m = inp;
        m.moduleSaltNonce++;
        assertNotEq(P.hash(m, "commit"), h, "module salt");
        m = inp;
        m.permit2Expiry++;
        assertNotEq(P.hash(m, "commit"), h, "expiry");
        m = inp;
        m.fundingWei++;
        assertNotEq(P.hash(m, "commit"), h, "funding");
        m = inp;
        m.maxFeePerGas++;
        assertNotEq(P.hash(m, "commit"), h, "fee cap");
    }

    // ---- pre-checks stop the run ----

    function test_preCheckStopsOnCodeAtThePredictedSafe() public {
        vm.etch(safe, hex"00");
        vm.expectRevert(bytes("precheck: predicted Safe address is in use"));
        this.preChecks(inp);
    }

    function test_preCheckStopsOnCodeAtThePredictedRoles() public {
        vm.etch(roles, hex"00");
        vm.expectRevert(bytes("precheck: predicted Roles address is in use"));
        this.preChecks(inp);
    }

    function test_preCheckStopsWhenTheAgentHasCode() public {
        vm.etch(inp.agent, hex"00");
        vm.expectRevert(bytes("precheck: agent has code"));
        this.preChecks(inp);
    }

    function test_preCheckStopsWhenTheAgentIsTheOwner() public {
        P.Inputs memory m = inp;
        m.agent = m.owner;
        vm.expectRevert(bytes("precheck: agent equals owner"));
        this.preChecks(m);
    }

    function test_preCheckStopsWhenThePoolPriceIsBelowTheFloor() public {
        // sqrtPriceX96 for 900 USDC per WETH: sqrt(900e6 / 1e18) * 2^96.
        uint160 low = uint160(2376844875427930127806318);
        vm.mockCall(
            A.POOL_WETH_USDC_500,
            abi.encodeCall(IDeployReads.slot0, ()),
            abi.encode(low, int24(0), uint16(0), uint16(0), uint16(0), uint8(0), true)
        );
        assertLt(spotPriceX36(), L_FLOOR);
        assertGt(spotPriceX36(), 899e24);
        vm.expectRevert(bytes("precheck: pool spot price is below the floor"));
        this.preChecks(inp);
    }

    function test_preCheckStopsOnAChangedDependency() public {
        vm.etch(A.UNIVERSAL_ROUTER_2_1_2, hex"6000");
        vm.expectRevert(bytes("fingerprint: Universal Router 2.1.2"));
        this.preChecks(inp);
    }

    function test_preCheckStopsOnAChangedUsdcImplementation() public {
        vm.store(A.USDC, USDC_IMPL_SLOT, bytes32(uint256(uint160(A.WETH))));
        vm.expectRevert(bytes("fingerprint: USDC implementation"));
        this.preChecks(inp);
    }

    function test_preCheckStopsOnAnotherChain() public {
        vm.chainId(84532);
        vm.expectRevert(bytes("precheck: chain ID is not 8453"));
        this.preChecks(inp);
    }

    // ---- Safe execution success ----

    /// With safeTxGas and gasPrice zero, as the plan encodes every Safe transaction, a failing
    /// inner call reverts the outer transaction (Safe 1.4.1, GS013): it cannot pass as a
    /// successful receipt. The launcher also requires the ExecutionSuccess log.
    function test_failingSafeInnerCallRevertsTheOuterTransaction() public {
        _run(1, 3);
        bytes memory bad = P.safeTx(inp.owner, A.WETH, abi.encodeCall(IERC20.transfer, (inp.agent, 1 ether)));
        vm.prank(inp.owner);
        vm.expectRevert(bytes("GS013"));
        (bool ok,) = safe.call(bad);
        ok;
    }

    function test_safeCallFromAnotherSenderReverts() public {
        _run(1, 3);
        P.Tx[] memory t = P.txs(inp);
        vm.prank(inp.agent);
        (bool ok,) = safe.call(t[3].data);
        assertFalse(ok, "the pre-validated signature is valid for the owner as sender only");
    }

    // ---- the pre-membership gate ----

    function _logsThroughStep8() internal returns (EvLog[] memory) {
        vm.recordLogs();
        _run(1, 8);
        return _rolesLogs(vm.getRecordedLogs());
    }

    function test_gatePassesOnThePlanAlone() public {
        EvLog[] memory logs = _logsThroughStep8();
        this.checkRolesLogs(inp, logs, false);
    }

    function test_gateFailsOnAnExtraGrant() public {
        vm.recordLogs();
        _run(1, 8);
        _ownerSafeCall(roles, abi.encodeCall(IRoles.scopeTarget, (L_ROLE_KEY, A.SWAP_ROUTER_02)));
        EvLog[] memory logs = _rolesLogs(vm.getRecordedLogs());
        vm.expectRevert(bytes("logs: unexpected number of Roles events"));
        this.checkRolesLogs(inp, logs, false);
    }

    function test_gateFailsOnAChangedEvent() public {
        EvLog[] memory logs = _logsThroughStep8();
        logs[4].data = abi.encode(L_ROLE_KEY, A.SWAP_ROUTER_02);
        vm.expectRevert(bytes("logs: unexpected Roles event where ScopeTarget was expected"));
        this.checkRolesLogs(inp, logs, false);
    }

    function test_gateFailsOnAnotherMember() public {
        vm.recordLogs();
        _run(1, 9);
        EvLog[] memory logs = _rolesLogs(vm.getRecordedLogs());
        this.checkRolesLogs(inp, logs, true);
        logs[6].data = abi.encode(inp.owner);
        vm.expectRevert(bytes("logs: unexpected Roles event where EnabledModule was expected"));
        this.checkRolesLogs(inp, logs, true);
    }

    // ---- state checks stop on other authority paths ----

    function test_checkFailsOnASecondSafeModule() public {
        _run(1, 8);
        _ownerSafeCall(safe, abi.encodeCall(ISafe.enableModule, (makeAddr("other module"))));
        vm.expectRevert(bytes("check: Safe module list"));
        this.checkAfter(inp, 8);
    }

    function test_checkFailsWhenTheAgentIsASafeModule() public {
        _run(1, 2);
        _ownerSafeCall(safe, abi.encodeCall(ISafe.enableModule, (inp.agent)));
        vm.expectRevert(bytes("check: Safe has a module before enableModule"));
        this.checkAfter(inp, 2);
    }

    function test_checkFailsOnAGuard() public {
        _run(1, 3);
        vm.store(safe, SAFE_GUARD_SLOT, bytes32(uint256(1)));
        vm.expectRevert(bytes("check: Safe guard is set"));
        this.checkAfter(inp, 3);
    }

    function test_checkFailsWhenMembershipExistsEarly() public {
        _run(1, 8);
        bytes32[] memory keys = new bytes32[](1);
        keys[0] = L_ROLE_KEY;
        bool[] memory member = new bool[](1);
        member[0] = true;
        _ownerSafeCall(roles, abi.encodeCall(IRoles.assignRoles, (inp.agent, keys, member)));
        vm.expectRevert(bytes("check: agent membership state"));
        this.checkAfter(inp, 8);
    }

    function test_checkFailsWhenTheAgentGainsCode() public {
        _run(1, 8);
        vm.etch(inp.agent, hex"00");
        vm.expectRevert(bytes("check: agent has code"));
        this.checkAfter(inp, 8);
    }

    function test_checkFailsOnUnexpectedSafeFunds() public {
        _run(1, 5);
        deal(A.WETH, safe, 1);
        vm.expectRevert(bytes("check: Safe WETH balance"));
        this.checkAfter(inp, 5);
    }
}
