// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IRoles} from "../interfaces/IRoles.sol";
import {UniswapV3SingleHopPreset as U} from "./UniswapV3SingleHopPreset.sol";

/// @notice #15 (permission drift): the owner call that sets one allowance key to a new one-off
/// balance, `setAllowance(key, balance, 0, 0, 0, 0)`, sent by the Safe to its Roles module. Same
/// shape as the preset's own allowance call (refill 0, period 0; Roles stores maxRefill 0 as the
/// uint128 maximum). It changes the allowance record only: membership, targets, function scopes
/// and token approvals stay as they are. The one encoder used by the fork test, the fixture script
/// and the recording.
library RaiseAllowance {
    function call(address roles, bytes32 allowanceKey, uint128 balance) internal pure returns (U.OwnerCall memory c) {
        c = U.OwnerCall(roles, abi.encodeCall(IRoles.setAllowance, (allowanceKey, balance, 0, 0, 0, 0)));
    }
}
