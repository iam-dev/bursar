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
    Range,
    RawResult,
    Verdict
} from "../src/sim/Classifier.sol";

/// #5.3 Classifier, offline. Synthetic data for every cell of the classification table, the
/// differential checks and malformed input. These vectors are the ones to reuse when the decoder
/// is ported to another language.
contract ClassifierTest is Test {
    uint8 internal constant PARAM_NOT_ALLOWED = 7;
    uint256 internal constant FIELD = 4 + 0x100; // any 32-byte field inside the calldata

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

    function _data(address field) internal pure returns (bytes memory) {
        bytes memory d = new bytes(4 + 0x260);
        d[0] = 0x35;
        d[3] = 0x4c;
        bytes32 w = bytes32(uint256(uint160(field)));
        for (uint256 i = 0; i < 32; i++) {
            d[FIELD + i] = w[i];
        }
        return d;
    }

    function _baseline() internal pure returns (Baseline memory b) {
        b.present = true;
        b.outcome = Outcome.AuthorizedSuccess;
        b.call = _call(_data(address(0x5AFE)));
    }

    function _control() internal pure returns (CallDesc memory) {
        return _call(_data(address(0xA9E47)));
    }

    function _range() internal pure returns (Range[] memory r) {
        r = new Range[](1);
        r[0] = Range(FIELD, 32);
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

    function _run(Expectation memory e, RawResult memory r) internal pure returns (Verdict memory) {
        return Classifier.classify(e, r, _control(), _baseline(), _range());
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
        Range[] memory noRanges = new Range[](0);
        Verdict memory v = Classifier.classify(_roles(2), _revert(_cv(2)), _control(), none, noRanges);
        _assert(v, Outcome.ExpectedRejection, Layer.Roles);
    }

    // ----- row 3: exactly the expected downstream error -----

    function test_expectedDownstreamError() public pure {
        RawResult memory direct = _innerFail(_perHop());
        RawResult memory wrapped = _innerFail(_wrapped(_perHop()));
        Expectation memory e = _downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP);

        Verdict memory v = _run(e, wrapped);
        _assert(v, Outcome.ExpectedRejection, Layer.Downstream);
        assertFalse(v.decoded.outer);
        assertTrue(v.decoded.wrapped);
        assertEq(v.decoded.args[0], 0);
        assertEq(v.decoded.args[1], 2e27);
        assertEq(v.decoded.args[2], 1.5e27);
        _assert(_run(e, direct), Outcome.ExpectedRejection, Layer.Downstream);

        _assert(_run(_success(), wrapped), Outcome.Inconclusive, Layer.Downstream);
        _assert(_run(_roles(PARAM_NOT_ALLOWED), wrapped), Outcome.Inconclusive, Layer.Downstream);
    }

    // ----- row 4: a different decoded error -----

    function test_differentError() public pure {
        // Another Roles status than the one tested.
        _assert(_run(_roles(PARAM_NOT_ALLOWED), _revert(_cv(17))), Outcome.Inconclusive, Layer.Roles);
        // Minimum output is not the per-hop floor, and the other way round.
        bytes memory minOut = abi.encodeWithSelector(K.V3_TOO_LITTLE_RECEIVED);
        _assert(
            _run(_downstream(K.V3_TOO_LITTLE_RECEIVED_PER_HOP), _innerFail(_wrapped(minOut))),
            Outcome.Inconclusive,
            Layer.Downstream
        );
        _assert(
            _run(_downstream(K.V3_TOO_LITTLE_RECEIVED), _innerFail(_wrapped(_perHop()))),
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
        _assert(_run(e, _innerFail(short)), Outcome.Inconclusive, Layer.Downstream);
        _assert(_run(e, _innerFail("")), Outcome.Inconclusive, Layer.Downstream);
        _assert(_run(e, _innerFail(hex"deadbeef")), Outcome.Inconclusive, Layer.Downstream);
        // ExecutionFailed with a bad offset, and with a length past the end.
        bytes memory badOffset = abi.encodeWithSelector(K.EXECUTION_FAILED, uint256(0), uint256(32), uint256(0));
        bytes memory badLength = abi.encodeWithSelector(K.EXECUTION_FAILED, uint256(0), uint256(64), uint256(1000));
        _assert(_run(e, _innerFail(badOffset)), Outcome.Inconclusive, Layer.Downstream);
        _assert(_run(e, _innerFail(badLength)), Outcome.Inconclusive, Layer.Downstream);
        // Only one level of wrapping is followed.
        _assert(_run(e, _innerFail(_wrapped(_wrapped(good)))), Outcome.Inconclusive, Layer.Downstream);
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

    function _diff(Baseline memory b, CallDesc memory c, Range[] memory r) internal pure returns (Verdict memory) {
        return Classifier.classify(_roles(PARAM_NOT_ALLOWED), _revert(_cv(PARAM_NOT_ALLOWED)), c, b, r);
    }

    function test_differential_valid() public pure {
        _assert(_diff(_baseline(), _control(), _range()), Outcome.ExpectedRejection, Layer.Roles);
    }

    function test_differential_missingOrFailedBaseline() public pure {
        Baseline memory none;
        _notAPass(_diff(none, _control(), _range()));
        Baseline memory b = _baseline();
        b.outcome = Outcome.Inconclusive;
        _notAPass(_diff(b, _control(), _range()));
        b.outcome = Outcome.ExpectedRejection;
        _notAPass(_diff(b, _control(), _range()));
    }

    function test_differential_contextMustMatch() public pure {
        CallDesc memory c;
        c = _control();
        c.chainId = 1;
        _notAPass(_diff(_baseline(), c, _range()));
        c = _control();
        c.blockNumber = 101;
        _notAPass(_diff(_baseline(), c, _range()));
        c = _control();
        c.blockHash = keccak256("other state");
        _notAPass(_diff(_baseline(), c, _range()));
        c = _control();
        c.caller = address(1);
        _notAPass(_diff(_baseline(), c, _range()));
        c = _control();
        c.roles = address(1);
        _notAPass(_diff(_baseline(), c, _range()));
        c = _control();
        c.roleKey = bytes32(uint256(1));
        _notAPass(_diff(_baseline(), c, _range()));
        c = _control();
        c.target = address(1);
        _notAPass(_diff(_baseline(), c, _range()));
        c = _control();
        c.value = 1;
        _notAPass(_diff(_baseline(), c, _range()));
        c = _control();
        c.operation = 1;
        _notAPass(_diff(_baseline(), c, _range()));
        // A missing block hash on both sides establishes nothing.
        Baseline memory b = _baseline();
        b.call.blockHash = bytes32(0);
        c = _control();
        c.blockHash = bytes32(0);
        _notAPass(_diff(b, c, _range()));
    }

    function test_differential_calldataMustDifferOnlyInTheField() public pure {
        CallDesc memory c;
        // A second change outside the declared range.
        c = _control();
        c.data[FIELD + 40] = 0x01;
        _notAPass(_diff(_baseline(), c, _range()));
        // No change inside the declared range.
        c = _call(_data(address(0x5AFE)));
        _notAPass(_diff(_baseline(), c, _range()));
        // Different length.
        c = _control();
        c.data = abi.encodePacked(c.data, bytes32(0));
        _notAPass(_diff(_baseline(), c, _range()));
        // No range, an empty range, a range past the end.
        _notAPass(_diff(_baseline(), _control(), new Range[](0)));
        Range[] memory r = new Range[](1);
        r[0] = Range(FIELD, 0);
        _notAPass(_diff(_baseline(), _control(), r));
        r[0] = Range(FIELD, 10_000);
        _notAPass(_diff(_baseline(), _control(), r));
        r[0] = Range(type(uint256).max, 32);
        _notAPass(_diff(_baseline(), _control(), r));
        // Two declared ranges, only one changed.
        r = new Range[](2);
        r[0] = Range(FIELD, 32);
        r[1] = Range(FIELD + 64, 32);
        _notAPass(_diff(_baseline(), _control(), r));
    }

    // ----- fuzz: arbitrary bytes never revert and never pass -----

    function testFuzz_randomBytesNeverPass(bytes memory data, bool success, uint8 kind, uint8 status) public pure {
        Expectation memory e;
        uint8 k = kind % 3;
        if (k == 0) e = _success();
        else if (k == 1) e = _roles(status % 20);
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
        _run(_roles(status % 20), RawResult("", false, abi.encodePacked(K.CONDITION_VIOLATION, tail)));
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
