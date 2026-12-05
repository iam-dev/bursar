// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";
import {Classifier, Outcome, Layer, Verdict} from "../src/sim/Classifier.sol";
import {Status} from "../src/interfaces/IRoles.sol";

/// #12.1 Allowance-key check (spec 12, amendment F4). Offline, synthetic verdicts.
contract ClassifierInfoTest is Test {
    bytes32 internal constant KEY = keccak256("bursar.spike4.WETH");

    function _rejection(bytes4 selector, uint256 argCount, bytes32 info) internal pure returns (Verdict memory v) {
        v.outcome = Outcome.ExpectedRejection;
        v.layer = Layer.Roles;
        v.cause = "rejected by Roles ConditionViolation(AllowanceExceeded)";
        v.decoded.present = true;
        v.decoded.outer = true;
        v.decoded.selector = selector;
        v.decoded.argCount = argCount;
        v.decoded.args[0] = uint8(Status.AllowanceExceeded);
        v.decoded.args[1] = uint256(info);
    }

    function test_matchingKeyStaysExpectedRejection() public pure {
        Verdict memory v = Classifier.requireInfo(_rejection(K.CONDITION_VIOLATION, 2, KEY), KEY);
        assertEq(uint8(v.outcome), uint8(Outcome.ExpectedRejection));
        assertEq(v.cause, "rejected by Roles ConditionViolation(AllowanceExceeded)");
    }

    function test_otherKeyIsInconclusive() public pure {
        Verdict memory v = Classifier.requireInfo(_rejection(K.CONDITION_VIOLATION, 2, keccak256("another key")), KEY);
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive));
        assertEq(
            v.cause,
            "rejected by Roles ConditionViolation(AllowanceExceeded), but its info argument is not the expected allowance key"
        );
    }

    function test_zeroInfoIsInconclusive() public pure {
        Verdict memory v = Classifier.requireInfo(_rejection(K.CONDITION_VIOLATION, 2, bytes32(0)), KEY);
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive));
    }

    function test_otherErrorIsInconclusive() public pure {
        Verdict memory v = Classifier.requireInfo(_rejection(K.NO_MEMBERSHIP, 0, KEY), KEY);
        assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive));
    }

    function test_otherOutcomesUnchanged() public pure {
        Verdict memory v = _rejection(K.CONDITION_VIOLATION, 2, keccak256("another key"));
        Outcome[3] memory others = [Outcome.Inconclusive, Outcome.AuthorizedSuccess, Outcome.UnexpectedSuccess];
        for (uint256 i = 0; i < others.length; i++) {
            v.outcome = others[i];
            Verdict memory w = Classifier.requireInfo(v, KEY);
            assertEq(uint8(w.outcome), uint8(others[i]));
            assertEq(w.cause, v.cause);
        }
    }
}
