// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ControlBase} from "./utils/ControlBase.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {Status} from "../src/interfaces/IRoles.sol";
import {ExperimentalWethUsdcPreset as P, SwapLayout} from "../src/presets/ExperimentalWethUsdcPreset.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";
import {Classifier, Outcome, Layer, CallDesc, Baseline, Field, RawResult, Verdict} from "../src/sim/Classifier.sol";

/// #6.4 Group C: structural rejections. The calldata differs from the positive control in length
/// or in more than one word, so the Classifier's single-field rule cannot apply and it must answer
/// inconclusive. What these tests establish directly is where the call was stopped:
///   Where.Roles      outer revert of the Roles call with a decoded Roles error (reason established)
///   Where.RolesOther outer revert with data that is not in the Roles error catalogue
///   Where.Downstream Roles allowed the call and the target failed: NOT a permission rejection
///   Where.Executed   the call went through (the test fails)
/// Called from the agent address.
contract StructuralControlsTest is ControlBase {
    enum Where {
        Executed,
        Roles,
        RolesOther,
        Downstream
    }

    struct Seen {
        Where where;
        uint8 status; // ConditionViolation status when where == Roles
        bytes4 selector; // outer selector, or the inner one when downstream
    }

    function _observe(string memory name, bytes memory data) internal returns (Seen memory s) {
        (Baseline memory b,) = _baseline();
        CallDesc memory c = _router(data);
        State memory before = _state();
        RawResult memory r = _exec(c);

        if (!r.success) {
            s.selector = bytes4(r.data);
            if (s.selector == K.CONDITION_VIOLATION && r.data.length == 68) {
                s.where = Where.Roles;
                s.status = uint8(uint256(_wordAt(r.data, 4)));
            } else {
                s.where = Where.RolesOther;
            }
        } else {
            (bool innerOk, bytes memory inner) = abi.decode(r.data, (bool, bytes));
            s.where = innerOk ? Where.Executed : Where.Downstream;
            if (inner.length >= 4) s.selector = bytes4(inner);
        }
        emit log_named_string(name, _whereName(s.where));
        if (s.where == Where.Roles) emit log_named_string("  status", K.statusName(s.status));
        else emit log_named_bytes32("  selector", bytes32(s.selector));

        assertTrue(s.where != Where.Executed, "a structural control executed");
        _assertUnchanged(before);

        // Bursar's reusable Classifier cannot tie this to one field: never an expected rejection.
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
        for (uint256 i = 0; i < all.length; i++) {
            Verdict memory v = Classifier.classify(_rolesExpectation(Status(s.status)), r, c, b, all[i]);
            assertEq(uint8(v.outcome), uint8(Outcome.Inconclusive), "classifier must stay inconclusive");
        }
    }

    function _assertRoles(string memory name, bytes memory data, Status status) internal {
        Seen memory s = _observe(name, data);
        assertEq(uint8(s.where), uint8(Where.Roles), "stopped by a decoded Roles error");
        assertEq(s.status, uint8(status), "status");
    }

    function _whereName(Where w) internal pure returns (string memory) {
        if (w == Where.Roles) return "rejected by Roles (outer ConditionViolation)";
        if (w == Where.RolesOther) return "outer revert, not a catalogued Roles error";
        if (w == Where.Downstream) return "Roles ALLOWED it; failed downstream (not a permission rejection)";
        return "EXECUTED";
    }

    function _floors(uint256 n) internal pure returns (uint256[] memory f) {
        f = new uint256[](n);
        for (uint256 i = 0; i < n; i++) {
            f[i] = FLOOR_X36;
        }
    }

    function _path() internal pure returns (bytes memory) {
        return abi.encodePacked(A.WETH, P.FEE, A.USDC);
    }

    function test_C1_extraCommand() public {
        Swap memory s = _positive();
        s.commands = hex"0000";
        _assertRoles("C1 extra command", _encodeWith(s, _path(), _floors(1), 2), Status.ParameterNotAllowed);
    }

    function test_C2_emptyInputs() public {
        _assertRoles("C2 empty inputs", _encodeWith(_positive(), _path(), _floors(1), 0), Status.ParameterNotAMatch);
    }

    function test_C3_oversizedInputs() public {
        _assertRoles(
            "C3 two inputs, one command", _encodeWith(_positive(), _path(), _floors(1), 2), Status.ParameterNotAMatch
        );
    }

    function test_C4_emptyFloorArray() public {
        _assertRoles(
            "C4 empty minHopPriceX36", _encodeWith(_positive(), _path(), _floors(0), 1), Status.ParameterNotAMatch
        );
    }

    function test_C5_oversizedFloorArray() public {
        _assertRoles(
            "C5 two minHopPriceX36 entries", _encodeWith(_positive(), _path(), _floors(2), 1), Status.ParameterNotAMatch
        );
    }

    function test_C6_unapprovedOutputToken() public {
        bytes memory path = abi.encodePacked(A.WETH, P.FEE, A.CBBTC);
        assertEq(path.length, _path().length, "same single-hop shape");
        _assertRoles(
            "C6 unapproved output token", _encodeWith(_positive(), path, _floors(1), 1), Status.ParameterNotAllowed
        );
    }

    function test_C7_twoHopPath() public {
        bytes memory path = abi.encodePacked(A.WETH, P.FEE, A.USDC, P.FEE, A.CBBTC);
        _assertRoles("C7 two-hop path", _encodeWith(_positive(), path, _floors(1), 1), Status.ParameterNotAllowed);
    }

    // ----- C8 malformed nested encodings -----
    // No error was predicted in the spec; the assertions below pin what was observed on 4 Dec 2026
    // so a change is noticed. None may execute.

    /// Roles v2.1.1 Decoder.sol (gnosisguild/zodiac-modifier-roles at commit 6ccfb2c, the one pinned in
    /// KnownErrors) declares `error CalldataOutOfBounds()`. It is not in the #5 error catalogue.
    bytes4 internal constant CALLDATA_OUT_OF_BOUNDS = bytes4(keccak256("CalldataOutOfBounds()"));

    function _assertDecoderRejection(string memory name, bytes memory data) internal {
        Seen memory s = _observe(name, data);
        assertEq(uint8(s.where), uint8(Where.RolesOther), "outer revert of the Roles call");
        assertEq(s.selector, CALLDATA_OUT_OF_BOUNDS, "Roles decoder: CalldataOutOfBounds()");
    }

    uint256 internal constant INPUT0_OFFSET_AT = 4 + 0xc0;
    uint256 internal constant PATH_OFFSET_AT = 4 + 0x160;
    uint256 internal constant FLOORS_OFFSET_AT = 4 + 0x1a0;
    uint256 internal constant PATH_LENGTH_AT = 4 + 0x1c0;

    function _mutated(uint256 at, uint256 expectedOld, uint256 value) internal view returns (bytes memory d) {
        d = _encode(_positive());
        assertEq(d.length, SwapLayout.LENGTH);
        assertEq(uint256(_wordAt(d, at)), expectedOld, "the word is the one this control means to change");
        assembly {
            mstore(add(add(d, 32), at), value)
        }
    }

    function test_C8a_pathOffsetOutsideInput() public {
        _assertDecoderRejection("C8a path offset outside inputs[0]", _mutated(PATH_OFFSET_AT, 0xc0, 0x1000));
    }

    /// OPEN: stopped before execution (the Roles call itself reverts and state is unchanged), but
    /// with empty revert data. The reason is not established, so this control does not count as
    /// "rejected for the right reason".
    function test_C8b_pathLengthBeyondData_reasonNotEstablished() public {
        Seen memory s = _observe("C8b path length beyond the data", _mutated(PATH_LENGTH_AT, 43, 0x1000));
        assertEq(uint8(s.where), uint8(Where.RolesOther), "outer revert of the Roles call");
        assertEq(s.selector, bytes4(0), "empty revert data");
    }

    function test_C8c_overlappingOffsets() public {
        // minHopPriceX36 points at the path: the two dynamic fields overlap.
        _assertRoles(
            "C8c floor array offset = path offset", _mutated(FLOORS_OFFSET_AT, 0x120, 0xc0), Status.ParameterNotAMatch
        );
    }

    function test_C8d_inputOffsetOutsideCalldata() public {
        _assertDecoderRejection("C8d inputs[0] offset outside the calldata", _mutated(INPUT0_OFFSET_AT, 0x20, 0x10000));
    }

    function _wordAt(bytes memory d, uint256 at) internal pure returns (bytes32 w) {
        assembly {
            w := mload(add(add(d, 32), at))
        }
    }
}
