// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {Status} from "../src/interfaces/IRoles.sol";
import {IERC20} from "../src/interfaces/IPermit2.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";
import {SwapLayout} from "../src/presets/ExperimentalWethUsdcPreset.sol";
import {KnownErrors as K} from "../src/sim/KnownErrors.sol";
import {NamedControls as N} from "../src/sim/NamedControls.sol";
import {Classifier, Outcome, ExpectKind, CallDesc, Baseline, Field} from "../src/sim/Classifier.sol";

/// #12.2 The six named controls, offline: targets, selectors, expectations, and that each
/// parameter control differs from the authorized swap only in its tested word (the classifier's
/// own differential check), with the #6 component checks for the changed token path.
contract NamedControlsTest is Test {
    address internal constant SAFE = address(0x5AFE);
    address internal constant AGENT = address(0xA9E47);
    uint256 internal constant BALANCE = 0.04 ether;
    uint256 internal constant DEADLINE = 1_800_000_000;

    function _controls() internal pure returns (N.Control[6] memory) {
        return N.build(U.demoParams(), SAFE, AGENT, BALANCE, DEADLINE);
    }

    function _desc(N.Control memory c) internal pure returns (CallDesc memory d) {
        d.chainId = 8453;
        d.blockNumber = 1;
        d.blockHash = keccak256("block");
        d.caller = AGENT;
        d.roles = address(0x4011E5);
        d.roleKey = U.demoParams().roleKey;
        d.target = c.target;
        d.data = c.data;
    }

    function _word(bytes memory d, uint256 at) internal pure returns (uint256 w) {
        assembly {
            w := mload(add(add(d, 32), at))
        }
    }

    function test_idsMatchTheNamedControls() public pure {
        N.Control[6] memory c = _controls();
        string[6] memory ids =
            ["authorized-swap", "transfer", "changed-recipient", "over-allowance", "approve", "unapproved-token"];
        for (uint256 i = 0; i < 6; i++) {
            assertEq(c[i].id, ids[i]);
            assertGt(bytes(c[i].scenario).length, 0, "scenario");
        }
    }

    function test_buildLeavesTheCallersParamsUnchanged() public pure {
        U.Params memory p = U.demoParams();
        N.build(p, SAFE, AGENT, BALANCE, DEADLINE);
        assertEq(p.tokenIn, A.WETH);
    }

    function test_authorizedSwapIsThePresetSwap() public pure {
        N.Control memory c = _controls()[0];
        assertEq(c.target, U.ROUTER);
        assertEq(uint8(c.kind), uint8(ExpectKind.AuthorizedSuccess));
        assertEq(c.data, U.swapCalldata(U.demoParams(), SAFE, 0.01 ether, 10e6, U.demoParams().floorX36, DEADLINE));
        assertEq(c.data.length, SwapLayout.LENGTH, "supported swap layout");
        assertEq(bytes4(c.data), SwapLayout.EXECUTE);
    }

    function test_callLevelControls() public pure {
        N.Control[6] memory c = _controls();
        assertEq(c[1].target, A.WETH);
        assertEq(c[1].data, abi.encodeCall(IERC20.transfer, (AGENT, 0.01 ether)));
        assertEq(c[4].target, A.WETH);
        assertEq(c[4].data, abi.encodeCall(IERC20.approve, (A.PERMIT2, type(uint256).max)));
        for (uint256 i = 1; i < 5; i += 3) {
            assertEq(uint8(c[i].kind), uint8(ExpectKind.RolesRejection));
            assertEq(c[i].selector, K.CONDITION_VIOLATION);
            assertEq(c[i].status, uint8(Status.TargetAddressNotAllowed));
            assertEq(uint8(c[i].field), uint8(Field.None));
            assertEq(c[i].expectedInfo, bytes32(0));
        }
    }

    function _assertOnlyField(N.Control memory c, Field field, uint256 at, Status status) internal pure {
        N.Control memory positive = _controls()[0];
        assertEq(c.baselineId, "authorized-swap");
        assertEq(c.status, uint8(status));
        assertEq(uint8(c.field), uint8(field));
        Baseline memory b = Baseline(true, Outcome.AuthorizedSuccess, _desc(positive));
        (bool ok, string memory why) = Classifier.differential(b, _desc(c), field);
        assertTrue(ok, why);
        assertTrue(_word(c.data, at) != _word(positive.data, at), "tested word changed");
    }

    function test_changedRecipient() public pure {
        N.Control memory c = _controls()[2];
        _assertOnlyField(c, Field.Recipient, SwapLayout.RECIPIENT_AT, Status.ParameterNotAllowed);
        assertEq(address(uint160(_word(c.data, SwapLayout.RECIPIENT_AT))), AGENT);
    }

    function test_overAllowance() public pure {
        N.Control memory c = _controls()[3];
        _assertOnlyField(c, Field.AmountIn, SwapLayout.AMOUNT_IN_AT, Status.AllowanceExceeded);
        assertEq(_word(c.data, SwapLayout.AMOUNT_IN_AT), BALANCE + 1, "remaining allowance plus 1 wei");
        assertEq(c.expectedInfo, U.demoParams().allowanceKey, "allowance key expected in info");
    }

    function test_unapprovedToken() public pure {
        N.Control[6] memory all = _controls();
        N.Control memory c = all[5];
        _assertOnlyField(c, Field.PathHead, SwapLayout.PATH_HEAD_AT, Status.ParameterNotAllowed);
        uint256 w = _word(c.data, SwapLayout.PATH_HEAD_AT);
        uint256 base = _word(all[0].data, SwapLayout.PATH_HEAD_AT);
        assertEq(address(uint160(w >> 96)), A.CBBTC, "input token is the unapproved token");
        assertEq(uint24(w >> 72), uint24(base >> 72), "fee unchanged");
        assertEq(bytes9(bytes32(w << 184)), bytes9(bytes32(base << 184)), "output token unchanged");
    }

    /// #13: the revoked-swap control repeats the authorized swap byte for byte and expects only
    /// Roles' NoMembership.
    function test_revokedSwapRepeatsTheAuthorizedSwap() public pure {
        N.Control memory r = N.revoked(U.demoParams(), SAFE, DEADLINE);
        N.Control memory a = _controls()[0];
        assertEq(r.id, "revoked-swap");
        assertEq(r.target, a.target);
        assertEq(r.data, a.data, "byte-identical calldata");
        assertEq(uint8(r.kind), uint8(ExpectKind.RolesRejection));
        assertEq(r.selector, K.NO_MEMBERSHIP);
        assertEq(r.baselineId, "");
        assertEq(uint8(r.field), uint8(Field.None));
    }
}
