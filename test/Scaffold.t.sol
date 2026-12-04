// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";

/// #4.1: the fork comes up on Base at the pinned block.
contract ScaffoldTest is Test {
    function setUp() public {
        vm.createSelectFork("base", A.FORK_BLOCK);
    }

    function test_forkIsBaseAtPinnedBlock() public view {
        assertEq(block.chainid, A.CHAIN_ID, "chain id");
        assertEq(block.number, A.FORK_BLOCK, "fork block");
    }
}
