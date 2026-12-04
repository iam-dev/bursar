// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {ISafe, ISafeProxyFactory} from "../src/interfaces/ISafe.sol";
import {IRoles, IModuleProxyFactory, ExecutionOptions} from "../src/interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../src/interfaces/IPermit2.sol";
import {ExperimentalWethUsdcPreset as P} from "../src/presets/ExperimentalWethUsdcPreset.sol";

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
    bytes32 internal constant ROLE_KEY = keccak256("bursar.spike4.agent");
    bytes32 internal constant ALLOWANCE_KEY = keccak256("bursar.spike4.WETH");
    uint256 internal constant SAFE_WETH = 1 ether;
    uint128 internal constant BUDGET = 0.05 ether;
    uint256 internal constant FLOOR_X36 = 1_000e24;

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
        IWETH(A.WETH).deposit{value: SAFE_WETH}();
        require(IERC20(A.WETH).transfer(address(safe), SAFE_WETH), "fund");

        uint48 expiry = uint48(block.timestamp + 30 days);
        _safeCall(A.WETH, abi.encodeCall(IERC20.approve, (A.PERMIT2, BUDGET)));
        _safeCall(
            A.PERMIT2, abi.encodeCall(IPermit2.approve, (A.WETH, A.UNIVERSAL_ROUTER_2_1_2, uint160(BUDGET), expiry))
        );
        _safeCall(address(roles), abi.encodeCall(roles.setAllowance, (ALLOWANCE_KEY, BUDGET, 0, 0, 0, 0)));

        bytes32[] memory keys = new bytes32[](1);
        keys[0] = ROLE_KEY;
        bool[] memory member = new bool[](1);
        member[0] = true;
        _safeCall(address(roles), abi.encodeCall(roles.assignRoles, (DEV_AGENT, keys, member)));
        _safeCall(address(roles), abi.encodeCall(roles.scopeTarget, (ROLE_KEY, A.UNIVERSAL_ROUTER_2_1_2)));
        _safeCall(
            address(roles),
            abi.encodeCall(
                roles.scopeFunction,
                (
                    ROLE_KEY,
                    A.UNIVERSAL_ROUTER_2_1_2,
                    P.EXECUTE_SELECTOR,
                    P.conditions(ALLOWANCE_KEY, FLOOR_X36),
                    ExecutionOptions.None
                )
            )
        );
        vm.stopBroadcast();

        string memory o = "fixture";
        vm.serializeAddress(o, "safe", address(safe));
        vm.serializeAddress(o, "roles", address(roles));
        vm.serializeAddress(o, "owner", DEV_OWNER);
        vm.serializeAddress(o, "agent", DEV_AGENT);
        vm.serializeBytes32(o, "roleKey", ROLE_KEY);
        string memory json = vm.serializeBytes32(o, "allowanceKey", ALLOWANCE_KEY);
        vm.writeJson(json, "sim-out/fixture.json");
    }

    function _safeCall(address to, bytes memory data) internal {
        bytes memory sig = abi.encodePacked(uint256(uint160(DEV_OWNER)), uint256(0), uint8(1));
        bool ok = safe.execTransaction(to, 0, data, 0, 0, 0, 0, address(0), payable(address(0)), sig);
        require(ok, "safe tx failed");
    }
}
