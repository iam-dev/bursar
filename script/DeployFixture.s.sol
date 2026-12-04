// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {ISafe, ISafeProxyFactory} from "../src/interfaces/ISafe.sol";
import {IRoles, IModuleProxyFactory} from "../src/interfaces/IRoles.sol";
import {IERC20} from "../src/interfaces/IPermit2.sol";
import {SpikeParams as S} from "../src/presets/ExperimentalWethUsdcPreset.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";

interface IWETH {
    function deposit() external payable;
}

/// #5.5 Deploys the #4 fixture on the LOCAL anvil fork started by script/simulate.sh.
///
/// The safety boundary is the launcher, not this contract: Solidity cannot see which RPC it is
/// talking to, and chain ID 8453 is also real Base. The launcher passes only its own loopback
/// URL, confirms the node is anvil, and uses anvil's unlocked development accounts (no private
/// key is given to forge). Do not run this script by hand against any other endpoint.
contract DeployFixture is Script {
    // anvil development accounts 0 and 1 (public test mnemonic "test test ... junk").
    address internal constant DEV_OWNER = 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266;
    address internal constant DEV_AGENT = 0x70997970C51812dc3A010C7d01b50e0d17dc79C8;

    ISafe internal safe;

    function run() external {
        require(block.chainid == A.CHAIN_ID, "not a Base fork");
        require(vm.envOr("BURSAR_LOCAL_ANVIL", false), "run through script/simulate.sh only");

        vm.startBroadcast(DEV_OWNER);

        address[] memory owners = new address[](1);
        owners[0] = DEV_OWNER;
        bytes memory safeInit = abi.encodeCall(
            ISafe.setup, (owners, 1, address(0), "", A.SAFE_FALLBACK_HANDLER, address(0), 0, payable(address(0)))
        );
        safe = ISafe(ISafeProxyFactory(A.SAFE_PROXY_FACTORY).createProxyWithNonce(A.SAFE_L2_SINGLETON, safeInit, 5));
        bytes memory rolesInit =
            abi.encodeWithSignature("setUp(bytes)", abi.encode(address(safe), address(safe), address(safe)));
        IRoles roles =
            IRoles(IModuleProxyFactory(A.MODULE_PROXY_FACTORY).deployModule(A.ROLES_MASTERCOPY_V2_1_1, rolesInit, 5));
        _safeCall(address(safe), abi.encodeCall(ISafe.enableModule, (address(roles))));

        // Demo funds: the development owner wraps anvil ETH and sends it to the Safe.
        IWETH(A.WETH).deposit{value: S.SAFE_WETH}();
        require(IERC20(A.WETH).transfer(address(safe), S.SAFE_WETH), "fund");

        uint48 expiry = uint48(block.timestamp + 30 days);
        U.OwnerCall[] memory calls = U.ownerCalls(U.demoParams(), address(roles), DEV_AGENT, expiry);
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        vm.stopBroadcast();

        string memory o = "fixture";
        vm.serializeAddress(o, "safe", address(safe));
        vm.serializeAddress(o, "roles", address(roles));
        vm.serializeAddress(o, "owner", DEV_OWNER);
        vm.serializeAddress(o, "agent", DEV_AGENT);
        vm.serializeBytes32(o, "roleKey", S.ROLE_KEY);
        string memory json = vm.serializeBytes32(o, "allowanceKey", S.ALLOWANCE_KEY);
        vm.writeJson(json, "sim-out/fixture.json");
    }

    function _safeCall(address to, bytes memory data) internal {
        bytes memory sig = abi.encodePacked(uint256(uint160(DEV_OWNER)), uint256(0), uint8(1));
        bool ok = safe.execTransaction(to, 0, data, 0, 0, 0, 0, address(0), payable(address(0)), sig);
        require(ok, "safe tx failed");
    }
}
