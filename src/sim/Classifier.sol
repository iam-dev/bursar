// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {KnownErrors as K} from "./KnownErrors.sol";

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

/// @notice A byte range of `data` (selector included) that the control intends to change.
struct Range {
    uint256 start;
    uint256 length;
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
struct Decoded {
    bool present;
    bool outer;
    bool wrapped;
    bytes4 selector;
    string name;
    uint256 argCount;
    uint256[3] args;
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
        Range[] memory ranges
    ) internal pure returns (Verdict memory v) {
        if (bytes(r.infraFailure).length != 0) {
            v.cause = string.concat("simulation not run as stated: ", r.infraFailure);
            return v;
        }
        if (r.success) return _returned(e, r.data);
        return _outerRevert(e, r.data, control, baseline, ranges);
    }

    // ----- the outer call returned: (bool innerSuccess, bytes innerData) -----

    function _returned(Expectation memory e, bytes memory data) private pure returns (Verdict memory v) {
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
        if (
            e.kind == ExpectKind.DownstreamRejection && e.selector == v.decoded.selector
                && !K.isRolesError(v.decoded.selector)
        ) {
            v.outcome = Outcome.ExpectedRejection;
            v.cause = string.concat("Roles allowed the call; the target rejected it with ", v.decoded.name);
            return v;
        }
        v.cause = string.concat(
            "Roles allowed the call; downstream failure ", v.decoded.name, ", not the result this control tests"
        );
    }

    // ----- the outer call reverted -----

    function _outerRevert(
        Expectation memory e,
        bytes memory data,
        CallDesc memory control,
        Baseline memory baseline,
        Range[] memory ranges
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
        v.layer = Layer.Roles;

        if (s == K.CONDITION_VIOLATION) {
            if (v.decoded.args[0] >= K.STATUS_COUNT) {
                v.layer = Layer.Unknown;
                v.cause = "ConditionViolation with a status outside the known range";
                return v;
            }
            uint8 status = uint8(v.decoded.args[0]);
            string memory what = string.concat("Roles ConditionViolation(", K.statusName(status), ")");
            if (e.kind != ExpectKind.RolesRejection || e.selector != s || e.status != status) {
                v.cause = string.concat(what, ", not the result this control tests");
                return v;
            }
            if (_needsDifferential(status)) {
                (bool okD, string memory why) = differential(baseline, control, ranges);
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
        return status == 0 || status > 4;
    }

    // ----- differential evidence (spec, amendment A3) -----

    /// @notice Checks, from the data itself, that `control` differs from a successful baseline
    /// only in the declared byte ranges of the calldata, in the same state.
    function differential(Baseline memory b, CallDesc memory c, Range[] memory ranges)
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
        if (ranges.length == 0) return (false, "no intended change declared");

        uint256 n = a.data.length;
        bool[] memory changed = new bool[](ranges.length);
        for (uint256 i = 0; i < ranges.length; i++) {
            if (ranges[i].length == 0 || ranges[i].start > n || ranges[i].length > n - ranges[i].start) {
                return (false, "declared range outside the calldata");
            }
        }
        for (uint256 p = 0; p < n; p++) {
            if (a.data[p] == c.data[p]) continue;
            bool inside;
            for (uint256 i = 0; i < ranges.length; i++) {
                if (p >= ranges[i].start && p - ranges[i].start < ranges[i].length) {
                    inside = true;
                    changed[i] = true;
                }
            }
            if (!inside) return (false, "calldata differs outside the intended field");
        }
        for (uint256 i = 0; i < ranges.length; i++) {
            if (!changed[i]) return (false, "intended field is unchanged");
        }
        return (true, "");
    }

    // ----- validated decoding; none of these revert -----

    /// @dev Decodes an error. `malformed` is true when the selector is known but the argument
    /// data does not have the exact length its signature requires.
    function _decodeError(bytes memory data, bool outer) private pure returns (Decoded memory d, bool malformed) {
        if (data.length < 4) return (d, false);
        bytes4 s = bytes4(uint32(_word(data, 0) >> 224));
        (string memory name, uint256 words) = K.describe(s);
        if (bytes(name).length == 0) return (d, false);
        d.present = true;
        d.outer = outer;
        d.selector = s;
        d.name = name;
        if (words == type(uint256).max) return (d, false); // dynamic: checked by the caller if used
        if (data.length != 4 + 32 * words) return (d, true);
        d.argCount = words;
        for (uint256 i = 0; i < words && i < 3; i++) {
            d.args[i] = _word(data, 4 + 32 * i);
        }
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
