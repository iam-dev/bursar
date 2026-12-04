// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SafeRolesFixture} from "./utils/SafeRolesFixture.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";

/// #4.3: the fixture is wired as the spec requires.
contract FixtureTest is SafeRolesFixture {
    function test_safeIsOneOfOneOwnedByOwner() public view {
        address[] memory owners = safe.getOwners();
        assertEq(owners.length, 1);
        assertEq(owners[0], owner);
        assertEq(safe.getThreshold(), 1);
    }

    function test_rolesProxyPointsAtMastercopy() public view {
        // EIP-1167 minimal proxy deployed by the ModuleProxyFactory
        bytes memory expected = abi.encodePacked(
            hex"363d3d373d3d3d363d73", A.ROLES_MASTERCOPY_V2_1_1, hex"5af43d82803e903d91602b57fd5bf3"
        );
        assertEq(address(roles).code, expected);
    }

    function test_rolesOwnerAvatarTargetAreSafe() public view {
        assertEq(roles.owner(), address(safe), "owner");
        assertEq(roles.avatar(), address(safe), "avatar");
        assertEq(roles.target(), address(safe), "target");
    }

    function test_rolesEnabledAsSafeModule() public view {
        assertTrue(safe.isModuleEnabled(address(roles)));
    }

    function test_ownerAndAgentDistinct() public view {
        assertTrue(owner != agent);
        assertTrue(agent != address(safe));
    }
}
