// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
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
import {SwapLayout} from "../src/presets/ExperimentalWethUsdcPreset.sol";
import {Status} from "../src/interfaces/IRoles.sol";

/// #5.3 Classifier, offline. Synthetic data for every cell of the classification table, the
/// differential checks and malformed input. These vectors are the ones to reuse when the decoder
/// is ported to another language.
contract ClassifierTest is Test {
    uint8 internal constant PARAM_NOT_ALLOWED = uint8(Status.ParameterNotAllowed);
    uint256 internal constant FIELD = SwapLayout.RECIPIENT_AT;
    uint256 internal constant BASE_FLOOR = 1e27;
    uint256 internal constant BASE_MIN_OUT = 10e6;

    // ----- builders -----

    function _success() internal pure returns (Expectation memory) {
        return Expectation(ExpectKind.AuthorizedSuccess, bytes4(0), 0);
    }

    function _roles(uint8 status) internal pure returns (Expectation memory) {
        return Expectation(ExpectKind.RolesRejection, K.CONDITION_VIOLATION, status);
    }

    function _downstream(bytes4 s) internal pure returns (Expectation memory) {
        return Expectation(ExpectKind.DownstreamRejection, s, 0);
    }

    function _call(bytes memory data) internal pure returns (CallDesc memory c) {
        c.chainId = 8453;
        c.blockNumber = 100;
        c.blockHash = keccak256("block");
        c.caller = address(0xA9E47);
        c.roles = address(0x4011E5);
        c.roleKey = keccak256("role");
        c.target = address(0x7A49E7);
        c.data = data;
    }

    function _data(address recipient) internal pure returns (bytes memory) {
        return _swap(recipient, BASE_MIN_OUT, BASE_FLOOR);
    }

    /// Synthetic calldata with the supported swap layout: selector, then zero words except the
    /// three fields the controls change.
    function _swap(address recipient, uint256 minOut, uint256 floor) internal pure returns (bytes memory d) {
        d = new bytes(SwapLayout.LENGTH);
        bytes4 sel = SwapLayout.EXECUTE;
        for (uint256 i = 0; i < 4; i++) {
            d[i] = sel[i];
        }
        _put(d, SwapLayout.RECIPIENT_AT, uint256(uint160(recipient)));
        _put(d, SwapLayout.AMOUNT_OUT_MIN_AT, minOut);
        _put(d, SwapLayout.HOP_FLOOR_AT, floor);
    }

    function _put(bytes memory d, uint256 at, uint256 value) internal pure {
        bytes32 w = bytes32(value);
        for (uint256 i = 0; i < 32; i++) {
            d[at + i] = w[i];
        }
    }

    function _baseline() internal pure returns (Baseline memory b) {
        b.present = true;
        b.outcome = Outcome.AuthorizedSuccess;
        b.call = _call(_data(address(0x5AFE)));
    }

    function _control() internal pure returns (CallDesc memory) {
        return _call(_data(address(0xA9E47)));
    }

    function _executed() internal pure returns (RawResult memory) {
        return RawResult("", true, abi.encode(true, bytes("")));
    }

    function _innerFail(bytes memory inner) internal pure returns (RawResult memory) {
        return RawResult("", true, abi.encode(false, inner));
    }

    function _revert(bytes memory data) internal pure returns (RawResult memory) {
        return RawResult("", false, data);
    }

    function _cv(uint256 status) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(K.CONDITION_VIOLATION, status, bytes32(0));
    }

    function _perHop() internal pure returns (bytes memory) {
        return abi.encodeWithSelector(K.V3_TOO_LITTLE_RECEIVED_PER_HOP, uint256(0), uint256(2e27), uint256(1.5e27));
    }

    function _wrapped(bytes memory inner) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(K.EXECUTION_FAILED, uint256(0), inner);
    }

    /// Recipient control: differs from the baseline in the recipient word only.
    function _run(Expectation memory e, RawResult memory r) internal pure returns (Verdict memory) {
        return Classifier.classify(e, r, _control(), _baseline(), Field.Recipient);
    }

    /// Per-hop control: only the floor is raised, to the minPrice that _perHop() reports.
    function _runHop(Expectation memory e, RawResult memory r) internal pure returns (Verdict memory) {
        return Classifier.classify(e, r, _call(_swap(address(0x5AFE), BASE_MIN_OUT, 2e27)), _baseline(), Field.HopFloor);
    }

    /// Minimum-output control: only amountOutMin is raised.
    function _runMinOut(Expectation memory e, RawResult memory r) internal pure returns (Verdict memory) {
        return
            Classifier.classify(e, r, _call(_swap(address(0x5AFE), 20e6, BASE_FLOOR)), _baseline(), Field.AmountOutMin);
    }

    function _assert(Verdict memory v, Outcome o, Layer l) internal pure {
        assertEq(uint8(v.outcome), uint8(o), v.cause);
        assertEq(uint8(v.layer), uint8(l), "layer");
        assertGt(bytes(v.cause).length, 0, "every verdict states a cause");
    }

    function _notAPass(Verdict memory v) internal pure {
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive), v.cause);
    }

    // ----- row 1: the call executed -----

    function test_executed() public pure {
        _assert(_run(_success(), _executed()), Outcome.AuthorizedSuccess, Layer.None);
        _assert(_run(_roles(PARAM_NOT_ALLOWED), _executed()), Outcome.UnexpectedSuccess, Layer.None);
        _assert(_run(_downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP), _executed()), Outcome.UnexpectedSuccess, Layer.None);
    }

    // ----- row 2: exactly the expected Roles error -----

    function test_expectedRolesError() public pure {
        RawResult memory r = _revert(_cv(PARAM_NOT_ALLOWED));
        _assert(_run(_success(), r), Outcome.Inconclusive, Layer.Roles);
        Verdict memory v = _run(_roles(PARAM_NOT_ALLOWED), r);
        _assert(v, Outcome.ExpectedRejection, Layer.Roles);
        assertTrue(v.decoded.outer);
        assertEq(v.decoded.name, "ConditionViolation");
        assertEq(v.decoded.args[0], PARAM_NOT_ALLOWED);
        _assert(_run(_downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP), r), Outcome.Inconclusive, Layer.Roles);
    }

    function test_membershipAndModuleAccess() public pure {
        bytes memory nm = abi.encodeWithSelector(K.NO_MEMBERSHIP);
        bytes memory na = abi.encodeWithSelector(K.NOT_AUTHORIZED, address(0xBEEF));
        Expectation memory eNm = Expectation(ExpectKind.RolesRejection, K.NO_MEMBERSHIP, 0);
        Expectation memory eNa = Expectation(ExpectKind.RolesRejection, K.NOT_AUTHORIZED, 0);
        _assert(_run(eNm, _revert(nm)), Outcome.ExpectedRejection, Layer.Roles);
        _assert(_run(eNa, _revert(na)), Outcome.ExpectedRejection, Layer.Roles);
        // Only when the control tests exactly that.
        _assert(_run(eNm, _revert(na)), Outcome.Inconclusive, Layer.Roles);
        _assert(_run(_roles(PARAM_NOT_ALLOWED), _revert(nm)), Outcome.Inconclusive, Layer.Roles);
        _assert(_run(_success(), _revert(nm)), Outcome.Inconclusive, Layer.Roles);
    }

    function test_targetLevelStatusNeedsNoBaseline() public pure {
        Baseline memory none;
        Verdict memory v = Classifier.classify(_roles(2), _revert(_cv(2)), _control(), none, Field.None);
        _assert(v, Outcome.ExpectedRejection, Layer.Roles);
    }

    // ----- row 3: exactly the expected downstream error -----

    function test_expectedDownstreamError() public pure {
        RawResult memory direct = _innerFail(_perHop());
        RawResult memory wrapped = _innerFail(_wrapped(_perHop()));
        Expectation memory e = _downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP);

        Verdict memory v = _runHop(e, wrapped);
        _assert(v, Outcome.ExpectedRejection, Layer.Downstream);
        assertFalse(v.decoded.outer);
        assertTrue(v.decoded.wrapped);
        assertEq(v.decoded.args[0], 0);
        assertEq(v.decoded.args[1], 2e27);
        assertEq(v.decoded.args[2], 1.5e27);
        _assert(_runHop(e, direct), Outcome.ExpectedRejection, Layer.Downstream);

        _assert(_runHop(_success(), wrapped), Outcome.Inconclusive, Layer.Downstream);
        _assert(_runHop(_roles(PARAM_NOT_ALLOWED), wrapped), Outcome.Inconclusive, Layer.Downstream);

        bytes memory minOut = abi.encodeWithSelector(K.V3_TOO_LITTLE_RECEIVED);
        _assert(
            _runMinOut(_downstream(K.V3_TOO_LITTLE_RECEIVED), _innerFail(minOut)),
            Outcome.ExpectedRejection,
            Layer.Downstream
        );
    }

    /// #5.8 Recognising the selector is not enough for a downstream rejection.
    function test_downstreamNeedsEvidence() public pure {
        Expectation memory e = _downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP);
        RawResult memory r = _innerFail(_perHop());
        Baseline memory none;
        CallDesc memory hop = _call(_swap(address(0x5AFE), BASE_MIN_OUT, 2e27));

        // No baseline, a failed baseline, a different state.
        _notAPass(Classifier.classify(e, r, hop, none, Field.HopFloor));
        Baseline memory b = _baseline();
        b.outcome = Outcome.Inconclusive;
        _notAPass(Classifier.classify(e, r, hop, b, Field.HopFloor));
        CallDesc memory other = _call(_swap(address(0x5AFE), BASE_MIN_OUT, 2e27));
        other.blockHash = keccak256("other state");
        _notAPass(Classifier.classify(e, r, other, _baseline(), Field.HopFloor));

        // The per-hop error is evidence only for a changed per-hop floor.
        _notAPass(Classifier.classify(e, r, hop, _baseline(), Field.None));
        _notAPass(Classifier.classify(e, r, hop, _baseline(), Field.AmountOutMin));
        _notAPass(_run(e, r)); // recipient control
        // Floor unchanged, or something else changed as well.
        _notAPass(
            Classifier.classify(
                e, r, _call(_swap(address(0x5AFE), BASE_MIN_OUT, BASE_FLOOR)), _baseline(), Field.HopFloor
            )
        );
        _notAPass(Classifier.classify(e, r, _call(_swap(address(0x5AFE), 20e6, 2e27)), _baseline(), Field.HopFloor));

        // The decoded arguments must describe this call.
        _notAPass(_runHop(e, _innerFail(_hopError(1, 2e27, 1.5e27)))); // hop index
        _notAPass(_runHop(e, _innerFail(_hopError(0, 3e27, 1.5e27)))); // minPrice is not the supplied floor
        _notAPass(_runHop(e, _innerFail(_hopError(0, 2e27, 2e27)))); // price not below the floor
        _notAPass(_runHop(e, _innerFail(_hopError(0, 2e27, 2e27 + 1))));
        _notAPass(_runHop(e, _innerFail(_hopError(0, 2e27, BASE_FLOOR - 1)))); // below the baseline's own floor

        // The minimum-output error is evidence only for a changed minimum output.
        bytes memory minOut = abi.encodeWithSelector(K.V3_TOO_LITTLE_RECEIVED);
        _notAPass(_runHop(_downstream(K.V3_TOO_LITTLE_RECEIVED), _innerFail(minOut)));
        _notAPass(
            Classifier.classify(
                _downstream(K.V3_TOO_LITTLE_RECEIVED), _innerFail(minOut), hop, none, Field.AmountOutMin
            )
        );
    }

    function _hopError(uint256 hop, uint256 minPrice, uint256 price) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(K.V3_TOO_LITTLE_RECEIVED_PER_HOP, hop, minPrice, price);
    }

    /// #5.8 Error(string) is decoded and validated; generic failures never qualify.
    function test_errorStringAndPanic() public pure {
        bytes memory err = abi.encodeWithSignature("Error(string)", "TRANSFER_FROM_FAILED");
        Verdict memory v = _run(_success(), _innerFail(err));
        _assert(v, Outcome.Inconclusive, Layer.Downstream);
        assertEq(v.decoded.name, "Error");
        assertEq(v.decoded.message, "TRANSFER_FROM_FAILED");

        // Even when a control explicitly expects them, with a valid comparison.
        _notAPass(_runHop(_downstream(K.ERROR_STRING), _innerFail(err)));
        _notAPass(_runMinOut(_downstream(K.ERROR_STRING), _innerFail(err)));
        _notAPass(_runHop(_downstream(K.PANIC), _innerFail(abi.encodeWithSelector(K.PANIC, uint256(0x11)))));
        _notAPass(_runHop(_downstream(K.EXECUTION_FAILED), _innerFail(_wrapped(_wrapped(_perHop())))));

        // Malformed Error(string) payloads: decoded as not established.
        bytes[6] memory bad = [
            abi.encodePacked(K.ERROR_STRING), // selector only
            abi.encodePacked(K.ERROR_STRING, uint256(64), uint256(4), bytes32("abcd")), // bad offset
            abi.encodePacked(K.ERROR_STRING, uint256(32), uint256(100), bytes32("abcd")), // length past the end
            abi.encodePacked(K.ERROR_STRING, uint256(32), uint256(4), bytes32("abcd"), bytes32(0)), // trailing word
            abi.encodePacked(K.ERROR_STRING, uint256(32), uint256(0)), // empty message
            abi.encodePacked(K.ERROR_STRING, uint256(32), uint256(4), bytes32(hex"61620063")) // control byte
        ];
        for (uint256 i = 0; i < bad.length; i++) {
            v = _run(_success(), _innerFail(bad[i]));
            _assert(v, Outcome.Inconclusive, Layer.Downstream);
            assertEq(bytes(v.decoded.message).length, 0);
            assertEq(v.cause, "Roles allowed the call; downstream failure, cause not established");
            _notAPass(_runHop(_downstream(K.ERROR_STRING), _innerFail(bad[i])));
        }
    }

    // ----- row 4: a different decoded error -----

    function test_differentError() public pure {
        // Another Roles status than the one tested.
        _assert(_run(_roles(PARAM_NOT_ALLOWED), _revert(_cv(17))), Outcome.Inconclusive, Layer.Roles);
        // Minimum output is not the per-hop floor, and the other way round.
        bytes memory minOut = abi.encodeWithSelector(K.V3_TOO_LITTLE_RECEIVED);
        _assert(
            _runHop(_downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP), _innerFail(_wrapped(minOut))),
            Outcome.Inconclusive,
            Layer.Downstream
        );
        _assert(
            _runMinOut(_downstream(K.V3_TOO_LITTLE_RECEIVED), _innerFail(_wrapped(_perHop()))),
            Outcome.Inconclusive,
            Layer.Downstream
        );
    }

    // ----- row 5: unknown, malformed, infrastructure -----

    function test_infrastructureFailure() public pure {
        RawResult memory r = RawResult("RPC timeout", true, abi.encode(true, bytes("")));
        _assert(_run(_success(), r), Outcome.Inconclusive, Layer.Unknown);
        _assert(_run(_roles(PARAM_NOT_ALLOWED), r), Outcome.Inconclusive, Layer.Unknown);
        _assert(_run(_downstream(K.V3_TOO_LITTLE_RECEIVED), r), Outcome.Inconclusive, Layer.Unknown);
    }

    function test_unknownAndEmptyReverts() public pure {
        Expectation memory e = _roles(PARAM_NOT_ALLOWED);
        _assert(_run(e, _revert("")), Outcome.Inconclusive, Layer.Unknown);
        _assert(_run(e, _revert(hex"d0")), Outcome.Inconclusive, Layer.Unknown);
        _assert(_run(e, _revert(hex"d0a9bf")), Outcome.Inconclusive, Layer.Unknown);
        _assert(_run(e, _revert(hex"deadbeef")), Outcome.Inconclusive, Layer.Unknown);
        _assert(_run(e, _revert(abi.encodeWithSelector(K.PANIC, uint256(0x11)))), Outcome.Inconclusive, Layer.Unknown);
        _assert(_run(e, _revert(abi.encodeWithSignature("Error(string)", "x"))), Outcome.Inconclusive, Layer.Unknown);
        // ModuleTransactionFailed hides the cause: Roles raised it, but nothing is established.
        _assert(
            _run(e, _revert(abi.encodeWithSelector(K.MODULE_TRANSACTION_FAILED))), Outcome.Inconclusive, Layer.Roles
        );
        _assert(
            _run(_success(), _revert(abi.encodeWithSelector(K.MODULE_TRANSACTION_FAILED))),
            Outcome.Inconclusive,
            Layer.Roles
        );
    }

    function test_malformedRolesError() public pure {
        Expectation memory e = _roles(PARAM_NOT_ALLOWED);
        bytes memory good = _cv(PARAM_NOT_ALLOWED);
        bytes memory truncated = new bytes(good.length - 1);
        for (uint256 i = 0; i < truncated.length; i++) {
            truncated[i] = good[i];
        }
        _notAPass(_run(e, _revert(truncated)));
        _notAPass(_run(e, _revert(abi.encodePacked(good, bytes32(0))))); // oversized
        _notAPass(_run(e, _revert(abi.encodePacked(K.CONDITION_VIOLATION)))); // selector only
        _notAPass(_run(e, _revert(_cv(20)))); // status out of range
        _notAPass(_run(e, _revert(_cv(type(uint256).max))));
        _notAPass(_run(e, _revert(_cv(256 + PARAM_NOT_ALLOWED)))); // must not truncate to 7
    }

    function test_malformedReturnData() public pure {
        Expectation memory e = _success();
        _notAPass(_run(e, RawResult("", true, "")));
        _notAPass(_run(e, RawResult("", true, abi.encode(true)))); // 32 bytes
        _notAPass(_run(e, RawResult("", true, abi.encode(uint256(2), uint256(64), uint256(0))))); // bool = 2
        _notAPass(_run(e, RawResult("", true, abi.encode(uint256(1), uint256(32), uint256(0))))); // bad offset
        _notAPass(_run(e, RawResult("", true, abi.encode(uint256(1), uint256(64), uint256(64))))); // length past the end
        _notAPass(_run(e, RawResult("", true, abi.encode(uint256(1), uint256(64), type(uint256).max))));
        _notAPass(_run(e, RawResult("", true, abi.encodePacked(abi.encode(true, bytes("")), hex"00")))); // 97 bytes
        _notAPass(_run(e, RawResult("", true, abi.encodePacked(abi.encode(true, bytes("")), bytes32(0))))); // trailing word
    }

    function test_malformedDownstreamError() public pure {
        Expectation memory e = _downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP);
        bytes memory good = _perHop();
        bytes memory short = new bytes(good.length - 32);
        for (uint256 i = 0; i < short.length; i++) {
            short[i] = good[i];
        }
        _assert(_runHop(e, _innerFail(short)), Outcome.Inconclusive, Layer.Downstream);
        _assert(_runHop(e, _innerFail("")), Outcome.Inconclusive, Layer.Downstream);
        _assert(_runHop(e, _innerFail(hex"deadbeef")), Outcome.Inconclusive, Layer.Downstream);
        // ExecutionFailed with a bad offset, and with a length past the end.
        bytes memory badOffset = abi.encodeWithSelector(K.EXECUTION_FAILED, uint256(0), uint256(32), uint256(0));
        bytes memory badLength = abi.encodeWithSelector(K.EXECUTION_FAILED, uint256(0), uint256(64), uint256(1000));
        _assert(_runHop(e, _innerFail(badOffset)), Outcome.Inconclusive, Layer.Downstream);
        _assert(_runHop(e, _innerFail(badLength)), Outcome.Inconclusive, Layer.Downstream);
        // Only one level of wrapping is followed.
        _assert(_runHop(e, _innerFail(_wrapped(_wrapped(good)))), Outcome.Inconclusive, Layer.Downstream);
    }

    function test_layersAreNotInterchangeable() public pure {
        // A Roles selector inside inner data is not a Roles rejection.
        _assert(
            _run(_roles(PARAM_NOT_ALLOWED), _innerFail(_cv(PARAM_NOT_ALLOWED))), Outcome.Inconclusive, Layer.Downstream
        );
        _assert(
            _run(_downstream(K.CONDITION_VIOLATION), _innerFail(_cv(PARAM_NOT_ALLOWED))),
            Outcome.Inconclusive,
            Layer.Downstream
        );
        // A router selector as the outer revert is not a downstream rejection.
        _assert(
            _run(_downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP), _revert(_perHop())), Outcome.Inconclusive, Layer.Unknown
        );
        _assert(
            _run(_downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP), _revert(_wrapped(_perHop()))),
            Outcome.Inconclusive,
            Layer.Unknown
        );
    }

    // ----- differential evidence -----

    function _diff(Baseline memory b, CallDesc memory c, Field f) internal pure returns (Verdict memory) {
        return Classifier.classify(_roles(PARAM_NOT_ALLOWED), _revert(_cv(PARAM_NOT_ALLOWED)), c, b, f);
    }

    function test_differential_valid() public pure {
        _assert(_diff(_baseline(), _control(), Field.Recipient), Outcome.ExpectedRejection, Layer.Roles);
    }

    function test_differential_missingOrFailedBaseline() public pure {
        Baseline memory none;
        _notAPass(_diff(none, _control(), Field.Recipient));
        Baseline memory b = _baseline();
        b.outcome = Outcome.Inconclusive;
        _notAPass(_diff(b, _control(), Field.Recipient));
        b.outcome = Outcome.ExpectedRejection;
        _notAPass(_diff(b, _control(), Field.Recipient));
    }

    function test_differential_contextMustMatch() public pure {
        CallDesc memory c;
        c = _control();
        c.chainId = 1;
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        c = _control();
        c.blockNumber = 101;
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        c = _control();
        c.blockHash = keccak256("other state");
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        c = _control();
        c.caller = address(1);
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        c = _control();
        c.roles = address(1);
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        c = _control();
        c.roleKey = bytes32(uint256(1));
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        c = _control();
        c.target = address(1);
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        c = _control();
        c.value = 1;
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        c = _control();
        c.operation = 1;
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        // A missing block hash on both sides establishes nothing.
        Baseline memory b = _baseline();
        b.call.blockHash = bytes32(0);
        c = _control();
        c.blockHash = bytes32(0);
        _notAPass(_diff(b, c, Field.Recipient));
    }

    function test_differential_calldataMustDifferOnlyInTheField() public pure {
        CallDesc memory c;
        // A second change outside the declared range.
        c = _control();
        c.data[FIELD + 40] = 0x01;
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        // No change inside the declared range.
        c = _call(_data(address(0x5AFE)));
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        // Different length.
        c = _control();
        c.data = abi.encodePacked(c.data, bytes32(0));
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        // No field declared, or the wrong one.
        _notAPass(_diff(_baseline(), _control(), Field.None));
        _notAPass(_diff(_baseline(), _control(), Field.AmountOutMin));
        _notAPass(_diff(_baseline(), _control(), Field.HopFloor));
    }

    /// #6.1 The four fields added for #6 follow the same rule: a change inside the field's own
    /// word is attributable to that field only; one byte before or after it is not.
    function test_differential_fieldsAddedInSix() public pure {
        Field[4] memory added = [Field.AmountIn, Field.PathHead, Field.PayerIsUser, Field.Commands];
        uint256[4] memory at =
            [SwapLayout.AMOUNT_IN_AT, SwapLayout.PATH_HEAD_AT, SwapLayout.PAYER_IS_USER_AT, SwapLayout.COMMANDS_AT];
        for (uint256 i = 0; i < added.length; i++) {
            CallDesc memory c = _call(_data(address(0x5AFE)));
            c.data[at[i] + 31] = 0x01;
            _assert(_diff(_baseline(), c, added[i]), Outcome.ExpectedRejection, Layer.Roles);
            for (uint256 j = 0; j < added.length; j++) {
                if (j != i) _notAPass(_diff(_baseline(), c, added[j]));
            }
            _notAPass(_diff(_baseline(), c, Field.Recipient));
            c.data[at[i] - 1] = 0x01;
            _notAPass(_diff(_baseline(), c, added[i]));
            c = _call(_data(address(0x5AFE)));
            c.data[at[i] + 32] = 0x01;
            _notAPass(_diff(_baseline(), c, added[i]));
        }
    }

    /// #5.8 A range cannot be widened to make a rejection attributable. The Classifier takes a
    /// Field, whose 32-byte position it defines itself, so "the whole calldata" or "recipient and
    /// the next word" cannot be declared. A control that changes the recipient together with
    /// anything else is not attributable to the recipient, whichever field is declared.
    function test_differential_broadRangeCannotEstablishRecipient() public pure {
        Field[8] memory all = [
            Field.None,
            Field.Recipient,
            Field.AmountOutMin,
            Field.HopFloor,
            Field.AmountIn,
            Field.PathHead,
            Field.PayerIsUser,
            Field.Commands
        ];
        CallDesc[3] memory broad = [
            _call(_swap(address(0xA9E47), 20e6, BASE_FLOOR)), // recipient and minimum output
            _call(_swap(address(0xA9E47), BASE_MIN_OUT, 2e27)), // recipient and floor
            _call(_swap(address(0xA9E47), 20e6, 2e27)) // all three
        ];
        for (uint256 i = 0; i < broad.length; i++) {
            for (uint256 f = 0; f < all.length; f++) {
                _notAPass(_diff(_baseline(), broad[i], all[f]));
            }
        }
        // A byte changed next to the recipient word, on either side.
        CallDesc memory c = _control();
        c.data[FIELD - 1] = 0x01;
        _notAPass(_diff(_baseline(), c, Field.Recipient));
        c = _control();
        c.data[FIELD + 32] = 0x01;
        _notAPass(_diff(_baseline(), c, Field.Recipient));
    }

    function test_differential_needsTheSupportedLayout() public pure {
        // Same single-word difference, but the calldata is not the supported swap shape.
        Baseline memory b = _baseline();
        CallDesc memory c = _control();
        b.call.data[0] = 0x00; // another selector on both sides
        c.data[0] = 0x00;
        _notAPass(_diff(b, c, Field.Recipient));
        b = _baseline();
        c = _control();
        b.call.data = abi.encodePacked(b.call.data, bytes32(0)); // another length on both sides
        c.data = abi.encodePacked(c.data, bytes32(0));
        _notAPass(_diff(b, c, Field.Recipient));
    }

    // ----- fuzz: arbitrary bytes never revert and never pass -----

    function testFuzz_randomBytesNeverPass(bytes memory data, bool success, uint8 kind, uint8 status) public pure {
        Expectation memory e;
        uint8 k = kind % 3;
        if (k == 0) e = _success();
        else if (k == 1) e = _roles(status % K.STATUS_COUNT);
        else e = _downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP);
        // Random bytes are, with overwhelming probability, not a valid result of any kind.
        vm.assume(data.length < 4 || !_startsWithKnownSelector(data));
        vm.assume(!success || data.length != 96);
        Verdict memory v = _run(e, RawResult("", success, data));
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive), v.cause);
    }

    function testFuzz_neverReverts(bytes memory data, bool success, bytes4 sel, uint8 status, bytes memory tail)
        public
        pure
    {
        // Known selectors followed by arbitrary bytes, as outer revert, inner data and wrapped data.
        bytes memory withSel = abi.encodePacked(sel, tail);
        Expectation memory e = Expectation(ExpectKind(status % 3), sel, status);
        _run(e, RawResult("", success, data));
        _run(e, RawResult("", false, withSel));
        _run(e, _innerFail(withSel));
        _run(e, _innerFail(abi.encodePacked(K.EXECUTION_FAILED, tail)));
        _run(_roles(status % K.STATUS_COUNT), RawResult("", false, abi.encodePacked(K.CONDITION_VIOLATION, tail)));
    }

    function _startsWithKnownSelector(bytes memory data) internal pure returns (bool) {
        bytes4 s;
        assembly {
            s := mload(add(data, 32))
        }
        (string memory n,) = K.describe(s);
        return bytes(n).length != 0;
    }
}
