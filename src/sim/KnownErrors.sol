// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Status} from "../interfaces/IRoles.sol";

/// @notice Error signatures the simulator can decode (#5.2). A selector match is a decoded
/// signature, not proof of which contract raised it: the Classifier takes the layer from where
/// the data appeared (outer revert of the Roles call, or inner data returned by it).
///
/// Sources, pinned:
/// - Zodiac Roles, gnosisguild/zodiac-modifier-roles @ 6ccfb2c63f35c661859467fe42c49bf879420edd
///   (packages/evm, version 2.1.1): Roles.sol, PermissionChecker.sol, Types.sol, Decoder.sol.
///   CalldataOutOfBounds() is Decoder.sol line 12, raised by Decoder.word (line 190) when a word
///   is read beyond the calldata. It names a decoder rejection of malformed calldata; it is not a
///   permission condition, so the Classifier never turns it into an expected rejection (#6.7).
///   NotAuthorized(address) comes from zodiac-core's Modifier (observed on the fork in #4.5).
/// - Uniswap/universal-router @ 3be05ae044039af7610414da0ac36e4944eea566:
///   interfaces/IUniversalRouter.sol, base/Dispatcher.sol, modules/uniswap/v3/V3SwapRouter.sol,
///   modules/uniswap/v3/BytesLib.sol, modules/Payments.sol.
/// - Uniswap/permit2 @ cc56ad0f3439c502c246fc5cfcc3db92bb8b7219:
///   src/interfaces/IAllowanceTransfer.sol (AllowanceExpired line 12, InsufficientAllowance line 16).
library KnownErrors {
    // --- Roles v2.1.1 (outer layer) ---
    bytes4 internal constant CONDITION_VIOLATION = bytes4(keccak256("ConditionViolation(uint8,bytes32)"));
    bytes4 internal constant NO_MEMBERSHIP = bytes4(keccak256("NoMembership()"));
    bytes4 internal constant NOT_AUTHORIZED = bytes4(keccak256("NotAuthorized(address)"));
    bytes4 internal constant MODULE_TRANSACTION_FAILED = bytes4(keccak256("ModuleTransactionFailed()"));
    bytes4 internal constant FUNCTION_SIGNATURE_TOO_SHORT = bytes4(keccak256("FunctionSignatureTooShort()"));
    bytes4 internal constant MALFORMED_MULTI_ENTRYPOINT = bytes4(keccak256("MalformedMultiEntrypoint()"));
    bytes4 internal constant CALLDATA_OUT_OF_BOUNDS = bytes4(keccak256("CalldataOutOfBounds()"));

    // --- Universal Router 2.1.2 (downstream layer) ---
    bytes4 internal constant EXECUTION_FAILED = bytes4(keccak256("ExecutionFailed(uint256,bytes)"));
    bytes4 internal constant TRANSACTION_DEADLINE_PASSED = bytes4(keccak256("TransactionDeadlinePassed()"));
    bytes4 internal constant LENGTH_MISMATCH = bytes4(keccak256("LengthMismatch()"));
    bytes4 internal constant INVALID_COMMAND_TYPE = bytes4(keccak256("InvalidCommandType(uint256)"));
    bytes4 internal constant BALANCE_TOO_LOW = bytes4(keccak256("BalanceTooLow()"));
    bytes4 internal constant INSUFFICIENT_TOKEN = bytes4(keccak256("InsufficientToken()"));
    bytes4 internal constant SLICE_OUT_OF_BOUNDS = bytes4(keccak256("SliceOutOfBounds()"));
    bytes4 internal constant V3_INVALID_SWAP = bytes4(keccak256("V3InvalidSwap()"));
    bytes4 internal constant V3_TOO_LITTLE_RECEIVED = bytes4(keccak256("V3TooLittleReceived()"));
    bytes4 internal constant V3_TOO_LITTLE_RECEIVED_PER_HOP =
        bytes4(keccak256("V3TooLittleReceivedPerHop(uint256,uint256,uint256)"));
    bytes4 internal constant V3_HOP_PRICE_AND_PATH_LENGTH_MISMATCH =
        bytes4(keccak256("V3HopPriceAndPathLengthMismatch()"));

    // --- Permit2 (downstream layer) ---
    bytes4 internal constant ALLOWANCE_EXPIRED = bytes4(keccak256("AllowanceExpired(uint256)"));
    bytes4 internal constant INSUFFICIENT_ALLOWANCE = bytes4(keccak256("InsufficientAllowance(uint256)"));

    // --- Solidity built-ins ---
    bytes4 internal constant ERROR_STRING = bytes4(keccak256("Error(string)"));
    bytes4 internal constant PANIC = bytes4(keccak256("Panic(uint256)"));

    /// @dev Number of members in the Roles Status enum (Types.sol), Ok = 0 .. EtherAllowanceExceeded = 19.
    uint8 internal constant STATUS_COUNT = uint8(type(Status).max) + 1;

    /// @return name the signature name, or "" when unknown
    /// @return staticWords number of 32-byte argument words for all-static signatures;
    ///         type(uint256).max when the arguments are dynamic (length checked elsewhere)
    function describe(bytes4 s) internal pure returns (string memory name, uint256 staticWords) {
        if (s == CONDITION_VIOLATION) return ("ConditionViolation", 2);
        if (s == NO_MEMBERSHIP) return ("NoMembership", 0);
        if (s == NOT_AUTHORIZED) return ("NotAuthorized", 1);
        if (s == MODULE_TRANSACTION_FAILED) return ("ModuleTransactionFailed", 0);
        if (s == FUNCTION_SIGNATURE_TOO_SHORT) return ("FunctionSignatureTooShort", 0);
        if (s == MALFORMED_MULTI_ENTRYPOINT) return ("MalformedMultiEntrypoint", 0);
        if (s == CALLDATA_OUT_OF_BOUNDS) return ("CalldataOutOfBounds", 0);
        if (s == EXECUTION_FAILED) return ("ExecutionFailed", type(uint256).max);
        if (s == TRANSACTION_DEADLINE_PASSED) return ("TransactionDeadlinePassed", 0);
        if (s == LENGTH_MISMATCH) return ("LengthMismatch", 0);
        if (s == INVALID_COMMAND_TYPE) return ("InvalidCommandType", 1);
        if (s == BALANCE_TOO_LOW) return ("BalanceTooLow", 0);
        if (s == INSUFFICIENT_TOKEN) return ("InsufficientToken", 0);
        if (s == SLICE_OUT_OF_BOUNDS) return ("SliceOutOfBounds", 0);
        if (s == V3_INVALID_SWAP) return ("V3InvalidSwap", 0);
        if (s == V3_TOO_LITTLE_RECEIVED) return ("V3TooLittleReceived", 0);
        if (s == V3_TOO_LITTLE_RECEIVED_PER_HOP) return ("V3TooLittleReceivedPerHop", 3);
        if (s == V3_HOP_PRICE_AND_PATH_LENGTH_MISMATCH) return ("V3HopPriceAndPathLengthMismatch", 0);
        if (s == ALLOWANCE_EXPIRED) return ("AllowanceExpired", 1);
        if (s == INSUFFICIENT_ALLOWANCE) return ("InsufficientAllowance", 1);
        if (s == ERROR_STRING) return ("Error", type(uint256).max);
        if (s == PANIC) return ("Panic", 1);
        return ("", 0);
    }

    /// @dev Errors that Roles (or the zodiac Modifier under it) raises itself.
    function isRolesError(bytes4 s) internal pure returns (bool) {
        return s == CONDITION_VIOLATION || s == NO_MEMBERSHIP || s == NOT_AUTHORIZED || s == MODULE_TRANSACTION_FAILED
            || s == FUNCTION_SIGNATURE_TOO_SHORT || s == MALFORMED_MULTI_ENTRYPOINT || s == CALLDATA_OUT_OF_BOUNDS;
    }

    function statusName(uint8 status) internal pure returns (string memory) {
        string[20] memory n = [
            "Ok",
            "DelegateCallNotAllowed",
            "TargetAddressNotAllowed",
            "FunctionNotAllowed",
            "SendNotAllowed",
            "OrViolation",
            "NorViolation",
            "ParameterNotAllowed",
            "ParameterLessThanAllowed",
            "ParameterGreaterThanAllowed",
            "ParameterNotAMatch",
            "NotEveryArrayElementPasses",
            "NoArrayElementPasses",
            "ParameterNotSubsetOfAllowed",
            "BitmaskOverflow",
            "BitmaskNotAllowed",
            "CustomConditionViolation",
            "AllowanceExceeded",
            "CallAllowanceExceeded",
            "EtherAllowanceExceeded"
        ];
        if (status >= STATUS_COUNT) return "";
        return n[status];
    }
}
