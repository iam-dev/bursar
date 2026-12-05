// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IRoles} from "../interfaces/IRoles.sol";
import {UniswapV3SingleHopPreset as U} from "./UniswapV3SingleHopPreset.sol";

/// @notice #13 (approach A): the owner call that removes one agent's membership of one role,
/// `assignRoles(agent, [roleKey], [false])`, sent by the Safe to its Roles module. It changes
/// membership only: targets, function scopes (condition trees), allowances and token approvals
/// stay as they are. The one encoder used by the fork test, the fixture script and the recording.
library RevokeMembership {
    function call(address roles, address agent, bytes32 roleKey) internal pure returns (U.OwnerCall memory c) {
        bytes32[] memory keys = new bytes32[](1);
        keys[0] = roleKey;
        bool[] memory memberOf = new bool[](1); // false
        c = U.OwnerCall(roles, abi.encodeCall(IRoles.assignRoles, (agent, keys, memberOf)));
    }
}
