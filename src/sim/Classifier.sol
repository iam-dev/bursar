// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {KnownErrors as K} from "./KnownErrors.sol";
import {Status} from "../interfaces/IRoles.sol";
import {SwapLayout} from "../presets/ExperimentalWethUsdcPreset.sol";

/// @notice Execution-test outcomes (CLAUDE.md, result 2).
enum Outcome {
    Inconclusive,
    AuthorizedSuccess,
    ExpectedRejection,
    UnexpectedSuccess
}

/// @notice Which layer produced the result. Taken from WHERE the data appeared, never from a
/// selector alone: an outer revert of the Roles call, or inner data returned by it.
enum Layer {
    Unknown,
    None, // the call executed
    Roles,
    Downstream // router, token or Permit2, after Roles allowed the call
}

enum ExpectKind {
    AuthorizedSuccess,
    RolesRejection,
    DownstreamRejection
}

/// @param selector RolesRejection: ConditionViolation, NoMembership or NotAuthorized.
///        DownstreamRejection: the one error the target must raise. Unused for AuthorizedSuccess.
/// @param status Roles Status, only for ConditionViolation.
struct Expectation {
    ExpectKind kind;
    bytes4 selector;
    uint8 status;
}

/// @notice One simulated call: execTransactionWithRoleReturnData(target, value, data, operation,
/// roleKey, false) sent to `roles` from `caller`, at one block of one chain.
struct CallDesc {
    uint256 chainId;
    uint256 blockNumber;
    bytes32 blockHash;
    address caller;
    address roles;
    bytes32 roleKey;
    address target;
    uint256 value;
    uint8 operation;
    bytes data;
}

/// @notice The positive control this control is compared with. `outcome` must be the verdict the
/// Classifier itself returned for that call.
struct Baseline {
    bool present;
    Outcome outcome;
    CallDesc call;
}

/// @notice The one field of the supported swap calldata that a control intends to change. The
/// byte position of each field is defined next to the calldata builder (SwapLayout); a caller
/// cannot declare an arbitrary or wider range.
enum Field {
    None,
    Recipient,
    AmountOutMin,
    HopFloor,
    // #6: appended, so the numbers of the first four stay as recorded in #5
    AmountIn,
    // Word-level only: the first path word holds the input token (20 bytes), the fee (3 bytes) and
    // the first 9 bytes of the output token. A difference in this word attributes a rejection to
    // the path word, not to one of those components. Which component changed is established by
    // the caller (in #6, the typed builders and the component assertions in the tests), so this
    // is not enough for attributing arbitrary calldata.
    PathHead,
    PayerIsUser,
    Commands
}

/// @param infraFailure non-empty when the simulation did not run as stated (RPC error, timeout,
///        wrong chain, missing block, malformed response). Then `success` and `data` are ignored.
/// @param success whether the outer call to Roles returned (true) or reverted (false)
/// @param data return data (abi-encoded (bool, bytes)) or revert data, exactly as received
struct RawResult {
    string infraFailure;
    bool success;
    bytes data;
}

/// @param outer true if the error was the outer revert of the Roles call, false if it was inner
///        data returned by Roles
/// @param wrapped true if the error was found inside one ExecutionFailed(commandIndex, message)
/// @param args static argument words, in order (argCount of them)
/// @param message the decoded string of Error(string); empty for every other error
struct Decoded {
    bool present;
    bool outer;
    bool wrapped;
    bytes4 selector;
    string name;
    uint256 argCount;
    uint256[3] args;
    string message;
}

struct Verdict {
    Outcome outcome;
    Layer layer;
    string cause;
    Decoded decoded;
}

/// @notice #5.3 Turns one raw simulation result into one outcome. Pure; never reverts on
/// malformed input (anything it cannot establish is Inconclusive); never alters the raw bytes.
library Classifier {
    function classify(
        Expectation memory e,
        RawResult memory r,
        CallDesc memory control,
        Baseline memory baseline,
        Field field
    ) internal pure returns (Verdict memory v) {
        if (bytes(r.infraFailure).length != 0) {
            v.cause = string.concat("simulation not run as stated: ", r.infraFailure);
            return v;
        }
        if (r.success) return _returned(e, r.data, control, baseline, field);
        return _outerRevert(e, r.data, control, baseline, field);
    }

    // ----- the outer call returned: (bool innerSuccess, bytes innerData) -----

    function _returned(
        Expectation memory e,
        bytes memory data,
        CallDesc memory control,
        Baseline memory baseline,
        Field field
    ) private pure returns (Verdict memory v) {
        (bool ok, bool innerSuccess, bytes memory inner) = _decodeBoolBytes(data);
        if (!ok) {
            v.cause = "malformed return data: not a valid (bool, bytes) encoding";
            return v;
        }
        if (innerSuccess) {
            v.layer = Layer.None;
            if (e.kind == ExpectKind.AuthorizedSuccess) {
                v.outcome = Outcome.AuthorizedSuccess;
                v.cause = "Roles allowed the call and it executed";
            } else {
                v.outcome = Outcome.UnexpectedSuccess;
                v.cause = "the call executed although a rejection was expected";
            }
            return v;
        }

        // Roles allowed the call; the target failed. Whatever follows is downstream.
        v.layer = Layer.Downstream;
        bool malformed;
        (v.decoded, malformed) = _decodeError(inner, false);
        if (v.decoded.present && v.decoded.selector == K.EXECUTION_FAILED) {
            (bool okW, bytes memory message) = _unwrapExecutionFailed(inner);
            if (!okW) {
                v.cause = "Roles allowed the call; downstream failure with malformed ExecutionFailed data";
                return v;
            }
            (v.decoded, malformed) = _decodeError(message, false);
            v.decoded.wrapped = true;
        }
        if (!v.decoded.present || malformed) {
            v.cause = "Roles allowed the call; downstream failure, cause not established";
            return v;
        }
        string memory what = v.decoded.name;
        if (bytes(v.decoded.message).length != 0) what = string.concat(what, "(\"", v.decoded.message, "\")");
        if (e.kind != ExpectKind.DownstreamRejection || e.selector != v.decoded.selector) {
            v.cause = string.concat(
                "Roles allowed the call; downstream failure ", what, ", not the result this control tests"
            );
            return v;
        }
        // Recognising the error is not enough: the rejection must be tied to the one field this
        // control changed, against a successful baseline in the same state.
        (bool supported, string memory why) = _downstreamEvidence(v.decoded, control, baseline, field);
        if (!supported) {
            v.cause = string.concat("Roles allowed the call; downstream ", what, " but not attributable: ", why);
            return v;
        }
        v.outcome = Outcome.ExpectedRejection;
        v.cause = string.concat("Roles allowed the call; the target rejected it with ", what);
    }

    /// @dev Which downstream errors can be an expected rejection, and what each must show.
    /// Generic failures (Error(string), Panic) and dynamic or Roles errors never qualify.
    function _downstreamEvidence(Decoded memory d, CallDesc memory control, Baseline memory baseline, Field field)
        private
        pure
        returns (bool ok, string memory reason)
    {
        bytes4 s = d.selector;
        if (s == K.ERROR_STRING || s == K.PANIC) return (false, "a generic failure is not a security rejection");
        if (K.isRolesError(s) || s == K.EXECUTION_FAILED) return (false, "not a downstream check");
        if (s == K.V3_TOO_LITTLE_RECEIVED_PER_HOP && field != Field.HopFloor) {
            return (false, "the per-hop check is evidence only for a changed per-hop floor");
        }
        if (s == K.V3_TOO_LITTLE_RECEIVED && field != Field.AmountOutMin) {
            return (false, "the minimum-output check is evidence only for a changed minimum output");
        }
        (ok, reason) = differential(baseline, control, field);
        if (!ok) return (ok, reason);
        if (s == K.V3_TOO_LITTLE_RECEIVED_PER_HOP) {
            // V3TooLittleReceivedPerHop(hopIndex, minPrice, price) must describe this very call.
            if (d.args[0] != 0) return (false, "unexpected hop index");
            if (d.args[1] != _word(control.data, SwapLayout.HOP_FLOOR_AT)) {
                return (false, "reported minimum price is not the floor this control supplied");
            }
            if (d.args[2] >= d.args[1]) return (false, "reported price is not below the reported floor");
            if (d.args[2] < _word(baseline.call.data, SwapLayout.HOP_FLOOR_AT)) {
                return (false, "reported price is below the floor the baseline executed at");
            }
        }
        return (true, "");
    }

    // ----- the outer call reverted -----

    function _outerRevert(
        Expectation memory e,
        bytes memory data,
        CallDesc memory control,
        Baseline memory baseline,
        Field field
    ) private pure returns (Verdict memory v) {
        bool malformed;
        (v.decoded, malformed) = _decodeError(data, true);
        if (!v.decoded.present || malformed) {
            v.cause = "reverted, cause not established (empty, unknown or malformed revert data)";
            return v;
        }
        bytes4 s = v.decoded.selector;
        if (!K.isRolesError(s)) {
            v.cause =
                string.concat("reverted with ", v.decoded.name, " outside Roles' own errors; cause not established");
            return v;
        }
        if (s == K.CONDITION_VIOLATION && v.decoded.args[0] >= K.STATUS_COUNT) {
            v.cause = "ConditionViolation with a status outside the known range";
            return v;
        }
        v.layer = Layer.Roles;

        if (s == K.CONDITION_VIOLATION) {
            uint8 status = uint8(v.decoded.args[0]);
            string memory what = string.concat("Roles ConditionViolation(", K.statusName(status), ")");
            if (e.kind != ExpectKind.RolesRejection || e.selector != s || e.status != status) {
                v.cause = string.concat(what, ", not the result this control tests");
                return v;
            }
            if (_needsDifferential(status)) {
                (bool okD, string memory why) = differential(baseline, control, field);
                if (!okD) {
                    v.cause = string.concat(what, " but not attributable: ", why);
                    return v;
                }
            }
            v.outcome = Outcome.ExpectedRejection;
            v.cause = string.concat("rejected by ", what);
            return v;
        }

        if ((s == K.NO_MEMBERSHIP || s == K.NOT_AUTHORIZED) && e.kind == ExpectKind.RolesRejection && e.selector == s) {
            v.outcome = Outcome.ExpectedRejection;
            v.cause = string.concat("rejected by Roles ", v.decoded.name);
            return v;
        }
        v.cause = string.concat("Roles ", v.decoded.name, ", not the result this control tests");
    }

    /// @dev Target, function, operation and send rejections name what was wrong. Every other
    /// status is parameter-level and carries no field index, so it needs the comparison.
    function _needsDifferential(uint8 status) private pure returns (bool) {
        return status == uint8(Status.Ok) || status > uint8(Status.SendNotAllowed);
    }

    // ----- #12, amendment F4 -----

    /// @notice An expected rejection by ConditionViolation stays expected only when its `info`
    /// argument (the second word) equals `expected`. Used for AllowanceExceeded, whose info names
    /// the allowance key that was exhausted: the status alone does not say which allowance it was.
    /// Every other verdict is returned unchanged. A mismatch becomes Inconclusive, never a fifth outcome.
    function requireInfo(Verdict memory v, bytes32 expected) internal pure returns (Verdict memory) {
        if (v.outcome != Outcome.ExpectedRejection) return v;
        if (
            v.decoded.selector == K.CONDITION_VIOLATION && v.decoded.argCount == 2
                && bytes32(v.decoded.args[1]) == expected
        ) {
            return v;
        }
        v.outcome = Outcome.Inconclusive;
        v.cause = string.concat(v.cause, ", but its info argument is not the expected allowance key");
        return v;
    }

    // ----- differential evidence (spec, amendment A3) -----

    /// @notice Checks, from the data itself, that `control` differs from a successful baseline
    /// only in the 32-byte word of `field`, in the same state. The field's position comes from
    /// SwapLayout, so both calls must have the supported swap layout.
    function differential(Baseline memory b, CallDesc memory c, Field field)
        internal
        pure
        returns (bool ok, string memory reason)
    {
        if (!b.present) return (false, "no baseline record");
        if (b.outcome != Outcome.AuthorizedSuccess) return (false, "baseline did not succeed");
        CallDesc memory a = b.call;
        if (a.chainId != c.chainId) return (false, "different chain");
        if (a.blockNumber != c.blockNumber || a.blockHash != c.blockHash) return (false, "different block or state");
        if (a.blockHash == bytes32(0)) return (false, "block hash missing");
        if (a.caller != c.caller) return (false, "different caller");
        if (a.roles != c.roles) return (false, "different Roles address");
        if (a.roleKey != c.roleKey) return (false, "different role");
        if (a.target != c.target) return (false, "different target");
        if (a.value != c.value) return (false, "different value");
        if (a.operation != c.operation) return (false, "different operation");
        if (a.data.length != c.data.length) return (false, "calldata lengths differ");

        uint256 at = _position(field);
        if (at == 0) return (false, "no intended field declared");
        if (
            a.data.length != SwapLayout.LENGTH || _selector(a.data) != SwapLayout.EXECUTE
                || _selector(c.data) != SwapLayout.EXECUTE
        ) return (false, "calldata is not the supported swap layout");

        bool changed;
        for (uint256 p = 0; p < a.data.length; p++) {
            if (a.data[p] == c.data[p]) continue;
            if (p < at || p >= at + 32) return (false, "calldata differs outside the intended field");
            changed = true;
        }
        if (!changed) return (false, "intended field is unchanged");
        return (true, "");
    }

    // ----- validated decoding; none of these revert -----

    /// @dev Decodes an error. `malformed` is true when the selector is known but the argument
    /// data does not have the exact length its signature requires.
    function _decodeError(bytes memory data, bool outer) private pure returns (Decoded memory d, bool malformed) {
        if (data.length < 4) return (d, false);
        bytes4 s = _selector(data);
        (string memory name, uint256 words) = K.describe(s);
        if (bytes(name).length == 0) return (d, false);
        d.present = true;
        d.outer = outer;
        d.selector = s;
        d.name = name;
        if (s == K.ERROR_STRING) {
            bool okS;
            (okS, d.message) = _decodeErrorString(data);
            return (d, !okS);
        }
        if (words == type(uint256).max) return (d, false); // ExecutionFailed: validated by _unwrapExecutionFailed
        if (data.length != 4 + 32 * words) return (d, true);
        d.argCount = words;
        for (uint256 i = 0; i < words && i < 3; i++) {
            d.args[i] = _word(data, 4 + 32 * i);
        }
    }

    /// @dev Error(string): offset, length and padding checked. A message that is empty or not
    /// printable ASCII is treated as malformed (it could not be shown or relied on).
    function _decodeErrorString(bytes memory data) private pure returns (bool ok, string memory message) {
        if (data.length < 4 + 64 || (data.length - 4) % 32 != 0) return (false, "");
        if (_word(data, 4) != 32) return (false, "");
        uint256 len = _word(data, 36);
        if (len == 0 || len > data.length - 68) return (false, "");
        if (68 + _pad32(len) != data.length) return (false, "");
        bytes memory m = _slice(data, 68, len);
        for (uint256 i = 0; i < len; i++) {
            if (uint8(m[i]) < 0x20 || uint8(m[i]) > 0x7e || m[i] == 0x22 || m[i] == 0x5c) return (false, "");
        }
        return (true, string(m));
    }

    /// @dev abi.decode(data, (bool, bytes)) with every length and offset checked.
    function _decodeBoolBytes(bytes memory data) private pure returns (bool ok, bool flag, bytes memory inner) {
        if (data.length < 96 || data.length % 32 != 0) return (false, false, inner);
        uint256 f = _word(data, 0);
        if (f > 1) return (false, false, inner);
        if (_word(data, 32) != 64) return (false, false, inner);
        uint256 len = _word(data, 64);
        if (len > data.length - 96) return (false, false, inner);
        if (96 + _pad32(len) != data.length) return (false, false, inner);
        return (true, f == 1, _slice(data, 96, len));
    }

    /// @dev ExecutionFailed(uint256 commandIndex, bytes message) -> message, checked.
    function _unwrapExecutionFailed(bytes memory data) private pure returns (bool ok, bytes memory message) {
        if (data.length < 4 + 96 || (data.length - 4) % 32 != 0) return (false, message);
        if (_word(data, 4 + 32) != 64) return (false, message);
        uint256 len = _word(data, 4 + 64);
        if (len > data.length - 100) return (false, message);
        if (100 + _pad32(len) != data.length) return (false, message);
        return (true, _slice(data, 100, len));
    }

    /// @return at byte position of the field's 32-byte word; 0 for Field.None
    function _position(Field f) private pure returns (uint256 at) {
        if (f == Field.Recipient) return SwapLayout.RECIPIENT_AT;
        if (f == Field.AmountOutMin) return SwapLayout.AMOUNT_OUT_MIN_AT;
        if (f == Field.HopFloor) return SwapLayout.HOP_FLOOR_AT;
        if (f == Field.AmountIn) return SwapLayout.AMOUNT_IN_AT;
        if (f == Field.PathHead) return SwapLayout.PATH_HEAD_AT;
        if (f == Field.PayerIsUser) return SwapLayout.PAYER_IS_USER_AT;
        if (f == Field.Commands) return SwapLayout.COMMANDS_AT;
        return 0;
    }

    /// @dev First four bytes; missing bytes read as zero.
    function _selector(bytes memory data) private pure returns (bytes4) {
        return bytes4(uint32(_word(data, 0) >> 224));
    }

    function _pad32(uint256 len) private pure returns (uint256) {
        return ((len + 31) / 32) * 32;
    }

    /// @dev Reads 32 bytes at `offset`; bytes past the end read as zero.
    function _word(bytes memory data, uint256 offset) private pure returns (uint256 w) {
        if (offset >= data.length) return 0;
        assembly {
            w := mload(add(add(data, 32), offset))
        }
        uint256 available = data.length - offset;
        if (available < 32) w = (w >> (8 * (32 - available))) << (8 * (32 - available));
    }

    /// @dev Caller guarantees start + len <= data.length.
    function _slice(bytes memory data, uint256 start, uint256 len) private pure returns (bytes memory out) {
        out = new bytes(len);
        for (uint256 i = 0; i < len; i++) {
            out[i] = data[start + i];
        }
    }
}
