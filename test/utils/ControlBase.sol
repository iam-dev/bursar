// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SpikeFixture} from "./SpikeFixture.sol";
import {BaseAddresses as A} from "../../src/config/BaseAddresses.sol";
import {IRoles, Status} from "../../src/interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../../src/interfaces/IPermit2.sol";
import {ExperimentalWethUsdcPreset as P} from "../../src/presets/ExperimentalWethUsdcPreset.sol";
import {KnownErrors as K} from "../../src/sim/KnownErrors.sol";
import {
    Classifier,
    Outcome,
    Layer,
    ExpectKind,
    Expectation,
    CallDesc,
    Baseline,
    Field,
    RawResult,
    Verdict
} from "../../src/sim/Classifier.sol";

/// @notice Shared base of the #6 control tests. Every control is called from the agent address
/// (vm.prank: execution as the agent, not a signed transaction; signing is subtask 6.5) through
/// execTransactionWithRoleReturnData(..., shouldRevert = false), from one snapshot, and classified
/// with the #5 Classifier.
abstract contract ControlBase is SpikeFixture {
    /// One typed description of the swap input, so a control changes a named component and
    /// nothing else. Defaults are the positive control.
    struct Swap {
        bytes commands;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMin;
        address tokenIn;
        uint24 fee;
        address tokenOut;
        bool payerIsUser;
        uint256 hopFloor;
    }

    /// Everything a rejected control must leave alone.
    struct State {
        uint256 safeWeth;
        uint256 safeUsdc;
        uint256 safeCbbtc;
        uint256 safeEth;
        uint256 agentWeth;
        uint256 agentUsdc;
        uint256 agentEth;
        uint128 rolesAllowance;
        uint256 erc20ToPermit2;
        uint256 erc20ToAgent;
        uint160 permit2ToRouter;
        uint160 permit2ToAgent;
    }

    uint256 internal start;
    uint256 internal deadline;
    bytes32 internal stateId;

    function setUp() public virtual override {
        super.setUp();
        // The Safe holds ETH as well, so a rejected value transfer is not explained by an empty balance.
        vm.deal(address(safe), 1 ether);
        _prepareState();
        deadline = block.timestamp + 600;
        stateId = keccak256(abi.encode(blockhash(block.number - 1), _stateName()));
        start = vm.snapshotState();
    }

    /// @dev Hook for a test contract that needs a different starting state (for example raised approvals).
    function _prepareState() internal virtual {}

    function _stateName() internal pure virtual returns (string memory) {
        return "fixture";
    }

    // ----- typed builders -----

    function _positive() internal view returns (Swap memory s) {
        s.commands = abi.encodePacked(P.V3_SWAP_EXACT_IN);
        s.recipient = address(safe);
        s.amountIn = AMOUNT_IN;
        s.amountOutMin = MIN_OUT;
        s.tokenIn = A.WETH;
        s.fee = P.FEE;
        s.tokenOut = A.USDC;
        s.payerIsUser = true;
        s.hopFloor = FLOOR_X36;
    }

    function _encode(Swap memory s) internal view returns (bytes memory) {
        uint256[] memory floors = new uint256[](1);
        floors[0] = s.hopFloor;
        return _encodeWith(s, abi.encodePacked(s.tokenIn, s.fee, s.tokenOut), floors, 1);
    }

    /// @dev Same encoding with an explicit path, floor array and number of (identical) inputs.
    function _encodeWith(Swap memory s, bytes memory path, uint256[] memory floors, uint256 inputCount)
        internal
        view
        returns (bytes memory)
    {
        bytes[] memory inputs = new bytes[](inputCount);
        for (uint256 i = 0; i < inputCount; i++) {
            inputs[i] = abi.encode(s.recipient, s.amountIn, s.amountOutMin, path, s.payerIsUser, floors);
        }
        return abi.encodeWithSelector(P.EXECUTE_SELECTOR, s.commands, inputs, deadline);
    }

    // ----- execution and classification -----

    function _desc(address to, uint256 value, bytes memory data, uint8 operation)
        internal
        view
        returns (CallDesc memory c)
    {
        c.chainId = block.chainid;
        c.blockNumber = block.number;
        c.blockHash = stateId;
        c.caller = agent;
        c.roles = address(roles);
        c.roleKey = ROLE_KEY;
        c.target = to;
        c.value = value;
        c.operation = operation;
        c.data = data;
    }

    function _exec(CallDesc memory c) internal returns (RawResult memory r) {
        vm.prank(agent);
        (r.success, r.data) = address(roles)
            .call(
                abi.encodeCall(
                    IRoles.execTransactionWithRoleReturnData, (c.target, c.value, c.data, c.operation, c.roleKey, false)
                )
            );
    }

    function _router(bytes memory data) internal view returns (CallDesc memory) {
        return _desc(A.UNIVERSAL_ROUTER_2_1_2, 0, data, 0);
    }

    function _rolesExpectation(Status status) internal pure returns (Expectation memory) {
        return Expectation(ExpectKind.RolesRejection, K.CONDITION_VIOLATION, uint8(status));
    }

    /// Runs the positive control from the starting state and returns it as the baseline with the
    /// USDC it produced. Leaves the state reverted to the start.
    function _baseline() internal returns (Baseline memory b, uint256 usdcOut) {
        vm.revertToState(start);
        CallDesc memory c = _router(_encode(_positive()));
        uint256 before = IERC20(A.USDC).balanceOf(address(safe));
        RawResult memory r = _exec(c);
        usdcOut = IERC20(A.USDC).balanceOf(address(safe)) - before;
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), r, c, b, Field.None);
        b.present = true;
        b.outcome = v.outcome;
        b.call = c;
        vm.revertToState(start);
    }

    // ----- state -----

    function _state() internal view returns (State memory s) {
        s.safeWeth = IERC20(A.WETH).balanceOf(address(safe));
        s.safeUsdc = IERC20(A.USDC).balanceOf(address(safe));
        s.safeCbbtc = IERC20(A.CBBTC).balanceOf(address(safe));
        s.safeEth = address(safe).balance;
        s.agentWeth = IERC20(A.WETH).balanceOf(agent);
        s.agentUsdc = IERC20(A.USDC).balanceOf(agent);
        s.agentEth = agent.balance;
        s.rolesAllowance = _allowanceBalance();
        s.erc20ToPermit2 = IERC20(A.WETH).allowance(address(safe), A.PERMIT2);
        s.erc20ToAgent = IERC20(A.WETH).allowance(address(safe), agent);
        (s.permit2ToRouter,,) = IPermit2(A.PERMIT2).allowance(address(safe), A.WETH, A.UNIVERSAL_ROUTER_2_1_2);
        (s.permit2ToAgent,,) = IPermit2(A.PERMIT2).allowance(address(safe), A.WETH, agent);
    }

    function _assertUnchanged(State memory a) internal view {
        assertEq(keccak256(abi.encode(_state())), keccak256(abi.encode(a)), "state changed");
    }

    /// The control is rejected by Roles itself (outer revert, decoded ConditionViolation with
    /// `status`), the Classifier calls it an expected rejection at the Roles layer, and nothing moved.
    function _assertRolesRejection(string memory name, CallDesc memory c, Status status, Baseline memory b, Field field)
        internal
        returns (Verdict memory v)
    {
        State memory before = _state();
        RawResult memory r = _exec(c);
        v = Classifier.classify(_rolesExpectation(status), r, c, b, field);
        emit log_named_string(name, v.cause);
        assertFalse(r.success, "outer call must revert");
        assertEq(bytes4(r.data), K.CONDITION_VIOLATION, "outer revert is ConditionViolation");
        assertEq(uint8(v.outcome), uint8(Outcome.ExpectedRejection), v.cause);
        assertEq(uint8(v.layer), uint8(Layer.Roles), "layer");
        assertEq(v.decoded.args[0], uint8(status), "status");
        _assertUnchanged(before);
    }
}
