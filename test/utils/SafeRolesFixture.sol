// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {BaseAddresses as A} from "../../src/config/BaseAddresses.sol";
import {ISafe, ISafeProxyFactory} from "../../src/interfaces/ISafe.sol";
import {IRoles, IModuleProxyFactory} from "../../src/interfaces/IRoles.sol";
import {UniswapV3SingleHopPreset as U} from "../../src/presets/UniswapV3SingleHopPreset.sol";

/// @notice Fork fixture: a 1-of-1 Safe and a Roles v2.1.1 proxy (owner = avatar = target = Safe),
/// deployed through the factories already on Base. Every test contract that inherits this starts
/// from the same pinned block and an identical fresh state.
abstract contract SafeRolesFixture is Test {
    address internal owner;
    address internal agent;
    ISafe internal safe;
    IRoles internal roles;

    function setUp() public virtual {
        vm.createSelectFork("base", A.FORK_BLOCK);
        owner = makeAddr("owner");
        agent = makeAddr("agent");

        address[] memory owners = new address[](1);
        owners[0] = owner;
        bytes memory safeInit = abi.encodeCall(
            ISafe.setup, (owners, 1, address(0), "", A.SAFE_FALLBACK_HANDLER, address(0), 0, payable(address(0)))
        );
        safe = ISafe(ISafeProxyFactory(A.SAFE_PROXY_FACTORY).createProxyWithNonce(A.SAFE_L2_SINGLETON, safeInit, 4));

        bytes memory rolesInit =
            abi.encodeWithSignature("setUp(bytes)", abi.encode(address(safe), address(safe), address(safe)));
        roles =
            IRoles(IModuleProxyFactory(A.MODULE_PROXY_FACTORY).deployModule(A.ROLES_MASTERCOPY_V2_1_1, rolesInit, 4));

        _safeCall(address(safe), abi.encodeCall(ISafe.enableModule, (address(roles))));
    }

    /// @dev Executes a call from the Safe, signed by its single owner (pre-approved signature:
    /// r = owner, s = 0, v = 1, valid because the owner is msg.sender).
    function _safeCall(address to, bytes memory data) internal {
        bytes memory sig = abi.encodePacked(uint256(uint160(owner)), uint256(0), uint8(1));
        vm.prank(owner);
        bool ok = safe.execTransaction(to, 0, data, 0, 0, 0, 0, address(0), payable(address(0)), sig);
        require(ok, "safe tx failed");
    }

    /// @dev The owner applies preset `p` for the agent: every UniswapV3SingleHopPreset.ownerCalls
    /// call, in order, through the Safe.
    function _applyPreset(U.Params memory p, uint48 permit2Expiry) internal {
        U.OwnerCall[] memory calls = U.ownerCalls(p, address(roles), agent, permit2Expiry);
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
    }

    /// @dev The 32-byte word of `d` at byte offset `at` (no bounds check).
    function _word(bytes memory d, uint256 at) internal pure returns (uint256 w) {
        assembly {
            w := mload(add(add(d, 32), at))
        }
    }

    /// @dev Overwrites the 32-byte word of `d` at byte offset `at` (no bounds check).
    function _setWord(bytes memory d, uint256 at, uint256 v) internal pure {
        assembly {
            mstore(add(add(d, 32), at), v)
        }
    }
}
