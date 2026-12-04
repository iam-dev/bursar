// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";
import {IRoles, Status} from "../src/interfaces/IRoles.sol";

/// #5.2 Error catalogue. Selector values are written out so a change to a signature string is
/// caught; the values were computed with `cast sig` from the signatures in the pinned sources.
contract KnownErrorsTest is Test {
    function _check(bytes4 s, bytes4 literal, string memory name, uint256 words) internal pure {
        assertEq(s, literal, name);
        (string memory n, uint256 w) = K.describe(s);
        assertEq(n, name);
        assertEq(w, words);
    }

    function test_rolesSelectors() public pure {
        _check(K.CONDITION_VIOLATION, 0xd0a9bf58, "ConditionViolation", 2);
        _check(K.NO_MEMBERSHIP, 0xfd8e9f28, "NoMembership", 0);
        _check(K.NOT_AUTHORIZED, 0x4a0bfec1, "NotAuthorized", 1);
        _check(K.MODULE_TRANSACTION_FAILED, 0xd27b44a9, "ModuleTransactionFailed", 0);
        _check(K.CALLDATA_OUT_OF_BOUNDS, 0x742638b4, "CalldataOutOfBounds", 0);
        assertTrue(K.isRolesError(K.CALLDATA_OUT_OF_BOUNDS), "raised by the Roles decoder");
        assertEq(K.CONDITION_VIOLATION, IRoles.ConditionViolation.selector, "same selector as the interface");
        assertEq(K.NO_MEMBERSHIP, IRoles.NoMembership.selector);
        assertEq(K.MODULE_TRANSACTION_FAILED, IRoles.ModuleTransactionFailed.selector);
    }

    function test_routerSelectors() public pure {
        _check(K.EXECUTION_FAILED, 0x2c4029e9, "ExecutionFailed", type(uint256).max);
        _check(K.V3_TOO_LITTLE_RECEIVED, 0x39d35496, "V3TooLittleReceived", 0);
        _check(K.V3_TOO_LITTLE_RECEIVED_PER_HOP, 0xb429f374, "V3TooLittleReceivedPerHop", 3);
        _check(K.V3_INVALID_SWAP, 0x316cf0eb, "V3InvalidSwap", 0);
        _check(K.TRANSACTION_DEADLINE_PASSED, 0x5bf6f916, "TransactionDeadlinePassed", 0);
        _check(K.SLICE_OUT_OF_BOUNDS, 0x3b99b53d, "SliceOutOfBounds", 0);
        assertTrue(K.V3_TOO_LITTLE_RECEIVED != K.V3_TOO_LITTLE_RECEIVED_PER_HOP, "two different checks");
    }

    function test_builtinsAndPermit2() public pure {
        _check(K.ERROR_STRING, 0x08c379a0, "Error", type(uint256).max);
        _check(K.PANIC, 0x4e487b71, "Panic", 1);
        _check(K.ALLOWANCE_EXPIRED, 0xd81b2f2e, "AllowanceExpired", 1);
        _check(K.INSUFFICIENT_ALLOWANCE, 0xf96fb071, "InsufficientAllowance", 1);
    }

    function test_unknownSelector() public pure {
        (string memory n,) = K.describe(0xdeadbeef);
        assertEq(bytes(n).length, 0);
        assertFalse(K.isRolesError(0xdeadbeef));
        assertFalse(K.isRolesError(K.V3_TOO_LITTLE_RECEIVED));
        assertTrue(K.isRolesError(K.CONDITION_VIOLATION));
    }

    function test_statusOrderMatchesInterface() public pure {
        assertEq(uint8(type(Status).max) + 1, K.STATUS_COUNT);
        assertEq(K.statusName(uint8(Status.Ok)), "Ok");
        assertEq(K.statusName(uint8(Status.DelegateCallNotAllowed)), "DelegateCallNotAllowed");
        assertEq(K.statusName(uint8(Status.TargetAddressNotAllowed)), "TargetAddressNotAllowed");
        assertEq(K.statusName(uint8(Status.FunctionNotAllowed)), "FunctionNotAllowed");
        assertEq(K.statusName(uint8(Status.SendNotAllowed)), "SendNotAllowed");
        assertEq(K.statusName(uint8(Status.ParameterNotAllowed)), "ParameterNotAllowed");
        assertEq(K.statusName(uint8(Status.ParameterLessThanAllowed)), "ParameterLessThanAllowed");
        assertEq(K.statusName(uint8(Status.ParameterNotAMatch)), "ParameterNotAMatch");
        assertEq(K.statusName(uint8(Status.AllowanceExceeded)), "AllowanceExceeded");
        assertEq(K.statusName(uint8(Status.EtherAllowanceExceeded)), "EtherAllowanceExceeded");
        assertEq(K.statusName(20), "");
        assertEq(K.statusName(255), "");
    }
}
