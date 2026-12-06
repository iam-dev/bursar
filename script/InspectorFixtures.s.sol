// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {ISafe, ISafeProxyFactory} from "../src/interfaces/ISafe.sol";
import {IRoles, IModuleProxyFactory, ExecutionOptions, ConditionFlat} from "../src/interfaces/IRoles.sol";
import {IERC20} from "../src/interfaces/IPermit2.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";

interface IWETHDeposit {
    function deposit() external payable;
}

interface ISafeAdmin {
    function addOwnerWithThreshold(address owner, uint256 threshold) external;
    function setGuard(address guard) external;
}

interface IRolesAdmin {
    function revokeTarget(bytes32 roleKey, address targetAddress) external;
    function revokeFunction(bytes32 roleKey, address targetAddress, bytes4 selector) external;
    function allowTarget(bytes32 roleKey, address targetAddress, ExecutionOptions options) external;
    function allowFunction(bytes32 roleKey, address targetAddress, bytes4 selector, ExecutionOptions options) external;
    function setDefaultRole(address module, bytes32 roleKey) external;
    function setTransactionUnwrapper(address to, bytes4 selector, address adapter) external;
}

/// A guard that allows everything, for the "guard set" variant only. Safe 1.4.1 requires ERC-165
/// support for the Guard interface (0xe6d7a83a).
contract InspectorNoopGuard {
    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0xe6d7a83a || id == 0x01ffc9a7;
    }

    function checkTransaction(
        address,
        uint256,
        bytes memory,
        uint8,
        uint256,
        uint256,
        uint256,
        address,
        address payable,
        bytes memory,
        address
    ) external {}

    function checkAfterExecution(bytes32, bool) external {}
}

/// A contract used as the agent address of the "contract agent" variant.
contract InspectorContractAgent {}

/// #10.2 Inspector fixtures: the demo Safe and one Safe per regression variant, deployed on a
/// LOCAL anvil fork of Base at the pinned block, each through the factories on Base and the
/// preset's own owner calls, then changed in exactly one way. Writes the addresses to
/// inspector/.fixtures/fixtures.json for the test harness.
///
/// The safety boundary is the launcher (inspector/test/global-setup.ts), not this contract: Solidity
/// cannot see which RPC it is talking to, and chain ID 8453 is also real Base. The launcher
/// starts its own loopback anvil, confirms it is anvil forked at the pinned block, and uses
/// anvil's unlocked development accounts (no private key is given to forge). Do not run this
/// script against any other endpoint.
contract InspectorFixtures is Script {
    // anvil development account 0 (public test mnemonic "test test ... junk") as the owner.
    address internal constant DEV_OWNER = 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266;
    // The agent and the other address are fresh addresses with no code and no key: anvil's
    // development accounts 1 and 2 carry an EIP-7702 delegation on Base at the pinned block, so
    // they are not plain externally owned accounts. The launcher unlocks these two on the local
    // anvil (anvil_impersonateAccount) and funds them with local ETH.
    address internal constant DEV_AGENT = address(uint160(uint256(keccak256("bursar.inspector.agent"))));
    address internal constant DEV_OTHER = address(uint160(uint256(keccak256("bursar.inspector.other"))));

    uint256 internal constant SAFE_WETH = 0.05 ether;
    bytes32 internal constant OTHER_ROLE = keccak256("bursar.inspector.other-role");

    ISafe internal safe;
    IRoles internal roles;
    uint256 internal salt = 1000;
    string internal out = "fixtures";
    string internal json;

    function run() external {
        require(block.chainid == A.CHAIN_ID, "not a Base fork");
        require(vm.envOr("BURSAR_LOCAL_ANVIL", false), "run through the inspector test launcher only");

        _demo("demo");
        _demo("demo-copy");
        _afterSwap();
        _permit2Expired();
        _rescoped();
        _targetRevoked();
        _wrongRoleKey();
        _wrongAgent();
        _extraOwner();
        _twoOwners();
        _extraModule();
        _guard();
        _allowanceAboveBudget();
        _periodicRefill();
        _agentOtherRole();
        _secondMember();
        _defaultRole();
        _extraTarget();
        _extraFunction();
        _executeWildcard();
        _otherRoleUsesAllowanceKey();
        _otherRoleOtherTree();
        _contractAgent();
        _unwrapper();
        _erc20AboveBudget();
        // #13, last so that every earlier fixture keeps its address: recorded before and after the
        // owner revokes the agent's membership.
        _demo("revocation");
        // #15, last for the same reason: recorded before and after the owner raises the allowance.
        _demo("drift");

        vm.writeJson(json, "inspector/.fixtures/fixtures.json");
    }

    // ----- building blocks -----

    /// A new 1-of-1 Safe with a Roles v2.1.1 module enabled and funded with SAFE_WETH. Owner
    /// transactions are sent by the development owner.
    function _base() internal {
        salt++;
        vm.startBroadcast(DEV_OWNER);
        address[] memory owners = new address[](1);
        owners[0] = DEV_OWNER;
        bytes memory safeInit = abi.encodeCall(
            ISafe.setup, (owners, 1, address(0), "", A.SAFE_FALLBACK_HANDLER, address(0), 0, payable(address(0)))
        );
        safe = ISafe(ISafeProxyFactory(A.SAFE_PROXY_FACTORY).createProxyWithNonce(A.SAFE_L2_SINGLETON, safeInit, salt));
        bytes memory rolesInit =
            abi.encodeWithSignature("setUp(bytes)", abi.encode(address(safe), address(safe), address(safe)));
        roles = IRoles(
            IModuleProxyFactory(A.MODULE_PROXY_FACTORY).deployModule(A.ROLES_MASTERCOPY_V2_1_1, rolesInit, salt)
        );
        _safeCall(address(safe), abi.encodeCall(ISafe.enableModule, (address(roles))));
        IWETHDeposit(A.WETH).deposit{value: SAFE_WETH}();
        require(IERC20(A.WETH).transfer(address(safe), SAFE_WETH), "fund");
        vm.stopBroadcast();
    }

    function _apply(U.Params memory p, address agent, uint48 expiry) internal {
        U.OwnerCall[] memory calls = U.ownerCalls(p, address(roles), agent, expiry);
        vm.startBroadcast(DEV_OWNER);
        for (uint256 i = 0; i < calls.length; i++) {
            _safeCall(calls[i].to, calls[i].data);
        }
        vm.stopBroadcast();
    }

    function _expiry() internal view returns (uint48) {
        return uint48(block.timestamp + 30 days);
    }

    function _owner(address to, bytes memory data) internal {
        vm.startBroadcast(DEV_OWNER);
        _safeCall(to, data);
        vm.stopBroadcast();
    }

    function _roles(bytes memory data) internal {
        _owner(address(roles), data);
    }

    function _record(string memory name, address agent) internal {
        string memory o = name;
        vm.serializeAddress(o, "safe", address(safe));
        vm.serializeAddress(o, "roles", address(roles));
        vm.serializeAddress(o, "owner", DEV_OWNER);
        string memory v = vm.serializeAddress(o, "agent", agent);
        json = vm.serializeString(out, name, v);
    }

    function _demoBase() internal {
        _base();
        _apply(U.demoParams(), DEV_AGENT, _expiry());
    }

    function _demo(string memory name) internal {
        _demoBase();
        _record(name, DEV_AGENT);
    }

    function _one(bytes32 key) internal pure returns (bytes32[] memory k, bool[] memory m) {
        k = new bytes32[](1);
        k[0] = key;
        m = new bool[](1);
        m[0] = true;
    }

    // ----- variants (one change each) -----

    function _afterSwap() internal {
        _base();
        U.Params memory p = U.demoParams();
        _apply(p, DEV_AGENT, _expiry());
        bytes memory data = U.swapCalldata(p, address(safe), 0.01 ether, 10e6, p.floorX36, block.timestamp + 1 hours);
        vm.startBroadcast(DEV_AGENT);
        require(roles.execTransactionWithRole(U.ROUTER, 0, data, 0, p.roleKey, true), "swap");
        vm.stopBroadcast();
        _record("after-swap", DEV_AGENT);
    }

    function _permit2Expired() internal {
        _base();
        _apply(U.demoParams(), DEV_AGENT, 1); // expiration 1: long past
        _record("permit2-expired", DEV_AGENT);
    }

    function _rescoped() internal {
        _base();
        U.Params memory p = U.demoParams();
        _apply(p, DEV_AGENT, _expiry());
        _roles(abi.encodeCall(IRolesAdmin.revokeTarget, (p.roleKey, U.ROUTER)));
        _roles(abi.encodeCall(IRoles.scopeTarget, (p.roleKey, U.ROUTER)));
        _roles(abi.encodeCall(IRolesAdmin.revokeFunction, (p.roleKey, U.ROUTER, U.EXECUTE_SELECTOR)));
        _roles(
            abi.encodeCall(
                IRoles.scopeFunction, (p.roleKey, U.ROUTER, U.EXECUTE_SELECTOR, U.conditions(p), ExecutionOptions.None)
            )
        );
        _record("rescoped", DEV_AGENT);
    }

    function _targetRevoked() internal {
        _base();
        U.Params memory p = U.demoParams();
        _apply(p, DEV_AGENT, _expiry());
        _roles(abi.encodeCall(IRolesAdmin.revokeTarget, (p.roleKey, U.ROUTER)));
        _record("target-revoked", DEV_AGENT);
    }

    function _wrongRoleKey() internal {
        _base();
        U.Params memory p = U.demoParams();
        p.roleKey = keccak256("bursar.inspector.wrong-role-key");
        _apply(p, DEV_AGENT, _expiry());
        _record("wrong-role-key", DEV_AGENT);
    }

    function _wrongAgent() internal {
        _base();
        _apply(U.demoParams(), DEV_OTHER, _expiry());
        _record("wrong-agent", DEV_AGENT); // registered agent is DEV_AGENT; the role went to DEV_OTHER
    }

    function _extraOwner() internal {
        _demoBase();
        _owner(address(safe), abi.encodeCall(ISafeAdmin.addOwnerWithThreshold, (DEV_OTHER, 1)));
        _record("extra-owner", DEV_AGENT);
    }

    function _twoOwners() internal {
        _demoBase();
        _owner(address(safe), abi.encodeCall(ISafeAdmin.addOwnerWithThreshold, (DEV_OTHER, 2)));
        _record("two-owners-threshold-2", DEV_AGENT);
    }

    function _extraModule() internal {
        _demoBase();
        _owner(address(safe), abi.encodeCall(ISafe.enableModule, (DEV_OTHER)));
        _record("extra-module", DEV_AGENT);
    }

    function _guard() internal {
        _demoBase();
        vm.startBroadcast(DEV_OWNER);
        address g = address(new InspectorNoopGuard());
        _safeCall(address(safe), abi.encodeCall(ISafeAdmin.setGuard, (g)));
        vm.stopBroadcast();
        _record("guard", DEV_AGENT);
    }

    function _allowanceAboveBudget() internal {
        _demoBase();
        U.Params memory p = U.demoParams();
        _roles(abi.encodeCall(IRoles.setAllowance, (p.allowanceKey, 0.06 ether, 0, 0, 0, 0)));
        _record("allowance-above-budget", DEV_AGENT);
    }

    function _periodicRefill() internal {
        _demoBase();
        U.Params memory p = U.demoParams();
        _roles(abi.encodeCall(IRoles.setAllowance, (p.allowanceKey, 0.05 ether, 0.05 ether, 0.01 ether, 1 days, 0)));
        _record("periodic-refill", DEV_AGENT);
    }

    function _agentOtherRole() internal {
        _demoBase();
        (bytes32[] memory k, bool[] memory m) = _one(OTHER_ROLE);
        _roles(abi.encodeCall(IRoles.assignRoles, (DEV_AGENT, k, m)));
        _record("agent-other-role", DEV_AGENT);
    }

    function _secondMember() internal {
        _demoBase();
        (bytes32[] memory k, bool[] memory m) = _one(U.demoParams().roleKey);
        _roles(abi.encodeCall(IRoles.assignRoles, (DEV_OTHER, k, m)));
        _record("second-member", DEV_AGENT);
    }

    function _defaultRole() internal {
        _demoBase();
        _roles(abi.encodeCall(IRolesAdmin.setDefaultRole, (DEV_AGENT, U.demoParams().roleKey)));
        _record("default-role", DEV_AGENT);
    }

    function _extraTarget() internal {
        _demoBase();
        _roles(abi.encodeCall(IRolesAdmin.allowTarget, (U.demoParams().roleKey, A.WETH, ExecutionOptions.None)));
        _record("extra-target", DEV_AGENT);
    }

    function _extraFunction() internal {
        _demoBase();
        _roles(
            abi.encodeCall(
                IRolesAdmin.allowFunction,
                (U.demoParams().roleKey, U.ROUTER, bytes4(keccak256("execute(bytes,bytes[])")), ExecutionOptions.None)
            )
        );
        _record("extra-function", DEV_AGENT);
    }

    function _executeWildcard() internal {
        _demoBase();
        _roles(
            abi.encodeCall(
                IRolesAdmin.allowFunction, (U.demoParams().roleKey, U.ROUTER, U.EXECUTE_SELECTOR, ExecutionOptions.None)
            )
        );
        _record("execute-wildcard", DEV_AGENT);
    }

    /// Another role, held by another address, whose tree spends the demo allowance key.
    function _otherRoleUsesAllowanceKey() internal {
        _demoBase();
        U.Params memory p = U.demoParams();
        p.roleKey = OTHER_ROLE;
        _roles(abi.encodeCall(IRoles.scopeTarget, (OTHER_ROLE, U.ROUTER)));
        _roles(
            abi.encodeCall(
                IRoles.scopeFunction, (OTHER_ROLE, U.ROUTER, U.EXECUTE_SELECTOR, U.conditions(p), ExecutionOptions.None)
            )
        );
        (bytes32[] memory k, bool[] memory m) = _one(OTHER_ROLE);
        _roles(abi.encodeCall(IRoles.assignRoles, (DEV_OTHER, k, m)));
        _record("other-role-uses-allowance-key", DEV_AGENT);
    }

    /// Another role, held by another address, with a tree that is not the preset's (another
    /// allowance key and floor). Its stored form cannot be tied to its events without decoding it.
    function _otherRoleOtherTree() internal {
        _demoBase();
        U.Params memory p = U.demoParams();
        p.roleKey = OTHER_ROLE;
        p.allowanceKey = keccak256("bursar.inspector.other-allowance");
        p.floorX36 += 1;
        _roles(abi.encodeCall(IRoles.scopeTarget, (OTHER_ROLE, U.ROUTER)));
        _roles(
            abi.encodeCall(
                IRoles.scopeFunction, (OTHER_ROLE, U.ROUTER, U.EXECUTE_SELECTOR, U.conditions(p), ExecutionOptions.None)
            )
        );
        (bytes32[] memory k, bool[] memory m) = _one(OTHER_ROLE);
        _roles(abi.encodeCall(IRoles.assignRoles, (DEV_OTHER, k, m)));
        _record("other-role-other-tree", DEV_AGENT);
    }

    function _contractAgent() internal {
        _base();
        vm.startBroadcast(DEV_OWNER);
        address c = address(new InspectorContractAgent());
        vm.stopBroadcast();
        _apply(U.demoParams(), c, _expiry());
        _record("contract-agent", c);
    }

    function _unwrapper() internal {
        _demoBase();
        _roles(abi.encodeCall(IRolesAdmin.setTransactionUnwrapper, (U.ROUTER, U.EXECUTE_SELECTOR, DEV_OTHER)));
        _record("unwrapper", DEV_AGENT);
    }

    function _erc20AboveBudget() internal {
        _demoBase();
        _owner(A.WETH, abi.encodeCall(IERC20.approve, (A.PERMIT2, 0.06 ether)));
        _record("erc20-above-budget", DEV_AGENT);
    }

    function _safeCall(address to, bytes memory data) internal {
        bytes memory sig = abi.encodePacked(uint256(uint160(DEV_OWNER)), uint256(0), uint8(1));
        bool ok = safe.execTransaction(to, 0, data, 0, 0, 0, 0, address(0), payable(address(0)), sig);
        require(ok, "safe tx failed");
    }
}
