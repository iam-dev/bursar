// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ControlBase} from "./utils/ControlBase.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {Status} from "../src/interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../src/interfaces/IPermit2.sol";
import {ExperimentalWethUsdcPreset as P, SwapLayout} from "../src/presets/ExperimentalWethUsdcPreset.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";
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
} from "../src/sim/Classifier.sol";

/// Shared by the two group B contracts: one typed change against the positive control, the
/// semantic check of that change, and the "wrong field declared" check.
abstract contract ParameterControlBase is ControlBase {
    function _word(bytes memory d, uint256 at) internal pure returns (uint256 w) {
        assembly {
            w := mload(add(add(d, 32), at))
        }
    }

    /// The control differs from the positive control in exactly the word at `at`.
    function _assertOnlyWordChanged(bytes memory control, uint256 at) internal view {
        bytes memory base = _encode(_positive());
        assertEq(control.length, base.length, "same length");
        for (uint256 p = 4; p < base.length; p += 32) {
            if (p == at) assertTrue(_word(control, p) != _word(base, p), "intended word unchanged");
            else assertEq(_word(control, p), _word(base, p), "another word changed");
        }
    }

    /// Rejected by Roles with `status`, attributable to `field` only.
    function _assertParameterRejection(string memory name, Swap memory s, uint256 at, Field field, Status status)
        internal
    {
        (Baseline memory b,) = _baseline();
        bytes memory data = _encode(s);
        _assertOnlyWordChanged(data, at);
        CallDesc memory c = _router(data);
        _assertRolesRejection(name, c, status, b, field);

        // The same rejection is not attributable to any other field, or without a baseline.
        RawResult memory r = _exec(c);
        Field wrong = field == Field.Recipient ? Field.AmountIn : Field.Recipient;
        Verdict memory v = Classifier.classify(_rolesExpectation(status), r, c, b, wrong);
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive), "wrong field declared");
        Baseline memory none;
        v = Classifier.classify(_rolesExpectation(status), r, c, none, field);
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive), "no baseline");
    }

    // Components of the first path word: input token (20 bytes), fee (3), first 9 bytes of the output token.
    function _pathTokenIn(bytes memory d) internal pure returns (address) {
        return address(uint160(_word(d, SwapLayout.PATH_HEAD_AT) >> 96));
    }

    function _pathFee(bytes memory d) internal pure returns (uint24) {
        return uint24(_word(d, SwapLayout.PATH_HEAD_AT) >> 72);
    }

    function _pathOutLead(bytes memory d) internal pure returns (bytes9) {
        return bytes9(bytes32(_word(d, SwapLayout.PATH_HEAD_AT) << 184));
    }
}

/// #6.3 Group B on the fixture state: one changed field per control. Called from the agent address.
contract ParameterControlsTest is ParameterControlBase {
    function test_B2_recipientAliasMsgSender() public {
        Swap memory s = _positive();
        s.recipient = address(1); // Universal Router alias for msg.sender
        _assertParameterRejection(
            "B2 recipient address(1)", s, SwapLayout.RECIPIENT_AT, Field.Recipient, Status.ParameterNotAllowed
        );
    }

    function test_B3_recipientAliasRouter() public {
        Swap memory s = _positive();
        s.recipient = address(2); // Universal Router alias for the router itself
        _assertParameterRejection(
            "B3 recipient address(2)", s, SwapLayout.RECIPIENT_AT, Field.Recipient, Status.ParameterNotAllowed
        );
    }

    function test_B6_zeroMinimumOutput() public {
        Swap memory s = _positive();
        s.amountOutMin = 0;
        _assertParameterRejection(
            "B6 amountOutMin 0", s, SwapLayout.AMOUNT_OUT_MIN_AT, Field.AmountOutMin, Status.ParameterLessThanAllowed
        );
    }

    function test_B7_unapprovedInputToken() public {
        Swap memory s = _positive();
        s.tokenIn = A.CBBTC;
        bytes memory data = _encode(s);
        bytes memory base = _encode(_positive());
        assertEq(_pathTokenIn(data), A.CBBTC, "input token is the unapproved token");
        assertEq(_pathFee(data), _pathFee(base), "fee unchanged");
        assertEq(_pathOutLead(data), _pathOutLead(base), "output token unchanged");
        _assertParameterRejection(
            "B7 unapproved input token", s, SwapLayout.PATH_HEAD_AT, Field.PathHead, Status.ParameterNotAllowed
        );
    }

    function test_B8_otherFeeTier() public {
        Swap memory s = _positive();
        s.fee = 3000;
        bytes memory data = _encode(s);
        bytes memory base = _encode(_positive());
        assertEq(_pathFee(data), 3000, "fee is the other tier");
        assertEq(_pathTokenIn(data), _pathTokenIn(base), "input token unchanged");
        assertEq(_pathOutLead(data), _pathOutLead(base), "output token unchanged");
        _assertParameterRejection(
            "B8 fee tier 3000", s, SwapLayout.PATH_HEAD_AT, Field.PathHead, Status.ParameterNotAllowed
        );
    }

    function test_B9_payerIsNotTheSafe() public {
        Swap memory s = _positive();
        s.payerIsUser = false;
        assertEq(_word(_encode(s), SwapLayout.PAYER_IS_USER_AT), 0, "payerIsUser is false");
        _assertParameterRejection(
            "B9 payerIsUser false", s, SwapLayout.PAYER_IS_USER_AT, Field.PayerIsUser, Status.ParameterNotAllowed
        );
    }

    function test_B10_allowRevertFlag() public {
        Swap memory s = _positive();
        s.commands = hex"80"; // V3_SWAP_EXACT_IN with the allow-revert flag
        bytes memory data = _encode(s);
        assertEq(_word(data, SwapLayout.COMMANDS_AT - 32), 1, "still one command");
        assertEq(_word(data, SwapLayout.COMMANDS_AT) >> 248, 0x80, "same command, allow-revert flag set");
        _assertParameterRejection(
            "B10 allow-revert flag", s, SwapLayout.COMMANDS_AT, Field.Commands, Status.ParameterNotAllowed
        );
    }

    /// The owner floor itself is accepted and the swap executes; one below it is rejected by Roles.
    function test_B11_floorBoundary() public {
        Swap memory s = _positive();
        assertEq(s.hopFloor, FLOOR_X36, "the positive control supplies exactly the owner floor");
        (Baseline memory b, uint256 usdcOut) = _baseline();
        assertEq(uint8(b.outcome), uint8(Outcome.AuthorizedSuccess), "owner floor accepted");
        assertGt(usdcOut, 0);

        s.hopFloor = FLOOR_X36 - 1;
        _assertParameterRejection(
            "B11 owner floor minus one", s, SwapLayout.HOP_FLOOR_AT, Field.HopFloor, Status.ParameterLessThanAllowed
        );
    }

    /// Lower boundary of amountOutMin: 1 is accepted by Roles (the condition is "greater than 0").
    function test_B6_minimumOutputOfOneIsAccepted() public {
        vm.revertToState(start);
        Swap memory s = _positive();
        s.amountOutMin = 1;
        CallDesc memory c = _router(_encode(s));
        Baseline memory none;
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), _exec(c), c, none, Field.None);
        assertEq(uint8(v.outcome), uint8(Outcome.AuthorizedSuccess), v.cause);
    }
}

/// #6.3 Group B, allowance controls. The owner has raised the ERC-20 and Permit2 approvals to the
/// Safe's whole WETH balance and left the Roles allowance at the budget, so the Roles allowance is
/// the only cap that binds.
contract AllowanceControlsTest is ParameterControlBase {
    uint256 internal constant RAISED = 1 ether;

    function _prepareState() internal override {
        _safeCall(A.WETH, abi.encodeCall(IERC20.approve, (A.PERMIT2, RAISED)));
        _safeCall(
            A.PERMIT2,
            abi.encodeCall(IPermit2.approve, (A.WETH, A.UNIVERSAL_ROUTER_2_1_2, uint160(RAISED), permit2Expiry))
        );
    }

    function _stateName() internal pure override returns (string memory) {
        return "fixture + approvals raised to 1 WETH";
    }

    /// Nothing but the Roles allowance can stop `amount` in this state.
    function _assertOnlyRolesBinds(uint256 amount) internal view {
        State memory s = _state();
        assertGe(s.safeWeth, amount, "Safe balance covers the amount");
        assertGe(s.erc20ToPermit2, amount, "ERC-20 approval covers the amount");
        assertGe(s.permit2ToRouter, amount, "Permit2 approval covers the amount");
        assertLt(s.rolesAllowance, amount, "Roles allowance is below the amount");
        assertEq(s.rolesAllowance, BUDGET, "Roles allowance is the budget");
    }

    /// A swap of exactly the budget executes in this state: the approvals are not in the way.
    function test_exactBudgetSucceeds() public {
        vm.revertToState(start);
        Swap memory s = _positive();
        s.amountIn = BUDGET;
        CallDesc memory c = _router(_encode(s));
        Baseline memory none;
        Verdict memory v =
            Classifier.classify(Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0), _exec(c), c, none, Field.None);
        assertEq(uint8(v.outcome), uint8(Outcome.AuthorizedSuccess), v.cause);
        assertEq(_allowanceBalance(), 0, "the whole Roles allowance was consumed");
        assertEq(IERC20(A.WETH).balanceOf(address(safe)), SAFE_WETH - BUDGET);
    }

    function test_B4_overAllowance() public {
        _assertOnlyRolesBinds(uint256(BUDGET) + 1);
        Swap memory s = _positive();
        s.amountIn = uint256(BUDGET) + 1;
        _assertParameterRejection(
            "B4 budget + 1 wei", s, SwapLayout.AMOUNT_IN_AT, Field.AmountIn, Status.AllowanceExceeded
        );
    }

    function test_B5_contractBalanceSentinel() public {
        Swap memory s = _positive();
        s.amountIn = 1 << 255; // Universal Router CONTRACT_BALANCE
        _assertParameterRejection(
            "B5 CONTRACT_BALANCE sentinel", s, SwapLayout.AMOUNT_IN_AT, Field.AmountIn, Status.AllowanceExceeded
        );
    }
}
