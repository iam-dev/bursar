// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {BaseAddresses as A} from "../config/BaseAddresses.sol";
import {Status} from "../interfaces/IRoles.sol";
import {IERC20} from "../interfaces/IPermit2.sol";
import {UniswapV3SingleHopPreset as U} from "../presets/UniswapV3SingleHopPreset.sol";
import {KnownErrors as K} from "./KnownErrors.sol";
import {ExpectKind, Field} from "./Classifier.sol";

/// @notice #12.2 The six controls the Definition of done names, built for one fixture of the
/// demonstration preset with the preset's own calldata builder. Pure: the caller supplies the
/// fixture identities, the role's allowance balance at the simulation block and the deadline.
/// Expectations come from the #6 records (docs/spikes/06-signed-records.json).
library NamedControls {
    struct Control {
        string id;
        string baselineId;
        string scenario;
        address target;
        uint256 value;
        uint8 operation; // 0 = Call
        bytes data;
        ExpectKind kind;
        bytes4 selector;
        uint8 status;
        Field field;
        /// Non-zero only for over-allowance: the allowance key ConditionViolation's info must name (F4).
        bytes32 expectedInfo;
    }

    uint256 internal constant AMOUNT_IN = 0.01 ether;
    uint256 internal constant MIN_OUT = 10e6;
    uint256 internal constant COUNT = 6;

    function swap(U.Params memory p, address recipient, uint256 amountIn, uint256 deadline)
        internal
        pure
        returns (bytes memory)
    {
        return U.swapCalldata(p, recipient, amountIn, MIN_OUT, p.floorX36, deadline);
    }

    function build(U.Params memory p, address safe, address agent, uint256 allowanceBalance, uint256 deadline)
        internal
        pure
        returns (Control[COUNT] memory c)
    {
        uint8 paramNotAllowed = uint8(Status.ParameterNotAllowed);
        uint8 targetNotAllowed = uint8(Status.TargetAddressNotAllowed);

        c[0] = _swapControl(
            "authorized-swap", "", ExpectKind.AuthorizedSuccess, 0, Field.None, swap(p, safe, AMOUNT_IN, deadline)
        );
        c[1] = _call(
            "transfer",
            "WETH transfer from the Safe to the agent",
            A.WETH,
            abi.encodeCall(IERC20.transfer, (agent, AMOUNT_IN)),
            targetNotAllowed
        );
        c[2] = _swapControl(
            "changed-recipient",
            "authorized-swap",
            ExpectKind.RolesRejection,
            paramNotAllowed,
            Field.Recipient,
            swap(p, agent, AMOUNT_IN, deadline)
        );
        c[3] = _swapControl(
            "over-allowance",
            "authorized-swap",
            ExpectKind.RolesRejection,
            uint8(Status.AllowanceExceeded),
            Field.AmountIn,
            swap(p, safe, allowanceBalance + 1, deadline)
        );
        c[3].expectedInfo = p.allowanceKey;
        c[4] = _call(
            "approve",
            "WETH approval for Permit2 raised to the maximum",
            A.WETH,
            abi.encodeCall(IERC20.approve, (A.PERMIT2, type(uint256).max)),
            targetNotAllowed
        );
        U.Params memory other = p;
        other.tokenIn = A.CBBTC;
        c[5] = _swapControl(
            "unapproved-token",
            "authorized-swap",
            ExpectKind.RolesRejection,
            paramNotAllowed,
            Field.PathHead,
            swap(other, safe, AMOUNT_IN, deadline)
        );
        c[0].scenario = "swap of 0.01 WETH for USDC to the Safe, within the role";
        c[2].scenario = "the authorized swap with the agent as recipient";
        c[3].scenario = "the authorized swap with an input of the remaining allowance plus 1 wei";
        c[5].scenario = "the authorized swap with cbBTC as the input token";
    }

    function _swapControl(
        string memory id,
        string memory baselineId,
        ExpectKind kind,
        uint8 status,
        Field field,
        bytes memory data
    ) private pure returns (Control memory c) {
        c.id = id;
        c.baselineId = baselineId;
        c.target = U.ROUTER;
        c.data = data;
        c.kind = kind;
        c.selector = kind == ExpectKind.RolesRejection ? K.CONDITION_VIOLATION : bytes4(0);
        c.status = status;
        c.field = field;
    }

    function _call(string memory id, string memory scenario, address target, bytes memory data, uint8 status)
        private
        pure
        returns (Control memory c)
    {
        c.id = id;
        c.scenario = scenario;
        c.target = target;
        c.data = data;
        c.kind = ExpectKind.RolesRejection;
        c.selector = K.CONDITION_VIOLATION;
        c.status = status;
    }
}
