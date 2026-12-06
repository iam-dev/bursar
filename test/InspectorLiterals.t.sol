// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SafeRolesFixture} from "./utils/SafeRolesFixture.sol";
import {PresetLiterals} from "./UniswapPreset.t.sol";
import {RolesEvents} from "./PresetNoOverlap.t.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";

interface IVersioned {
    function VERSION() external view returns (string memory);
}

/// #10.1: every value in inspector/src/literals.json, the file the TypeScript inspector reads,
/// checked at the pinned fork block against the deployed contracts and against what the owner's
/// preset transactions write. The inspector takes its expected values from that file only, so a
/// literal that drifts from the chain or from the Solidity preset fails here.
contract InspectorLiteralsTest is SafeRolesFixture, PresetLiterals {
    string internal json;

    string[12] internal CONTRACTS = [
        "safeL2Singleton",
        "safeProxyFactory",
        "safeFallbackHandler",
        "rolesMastercopy",
        "moduleProxyFactory",
        "universalRouter",
        "permit2",
        "weth",
        "usdc",
        "usdcImplementation",
        "poolWethUsdc500",
        "v3Factory"
    ];

    string[20] internal EVENTS = [
        "AllowTarget",
        "RevokeTarget",
        "ScopeTarget",
        "AllowFunction",
        "RevokeFunction",
        "ScopeFunction",
        "SetAllowance",
        "ConsumeAllowance",
        "AssignRoles",
        "SetDefaultRole",
        "SetUnwrapAdapter",
        "EnabledModule",
        "DisabledModule",
        "OwnershipTransferred",
        "AvatarSet",
        "TargetSet",
        "RolesModSetup",
        "Initialized",
        "HashExecuted",
        "HashInvalidated"
    ];

    function setUp() public override {
        super.setUp();
        json = vm.readFile("inspector/src/literals.json");
    }

    function _addr(string memory key) internal view returns (address) {
        return vm.parseJsonAddress(json, key);
    }

    function _b32(string memory key) internal view returns (bytes32) {
        return vm.parseJsonBytes32(json, key);
    }

    function _contract(string memory name) internal view returns (address) {
        return _addr(string.concat(".contracts.", name, ".address"));
    }

    function _contains(bytes memory code, bytes32 word) internal pure returns (bool found) {
        if (code.length < 32) return false;
        uint256 last = code.length - 32;
        assembly {
            let p := add(code, 32)
            for { let i := 0 } iszero(gt(i, last)) { i := add(i, 1) } {
                if eq(mload(add(p, i)), word) {
                    found := 1
                    break
                }
            }
        }
    }

    function test_chainAndBlock() public view {
        assertEq(vm.parseJsonUint(json, ".chainId"), A.CHAIN_ID, "chain ID");
        assertEq(block.chainid, A.CHAIN_ID, "fork chain ID");
        assertEq(vm.parseJsonUint(json, ".pinnedBlock"), A.FORK_BLOCK, "pinned block");
        assertEq(vm.parseJsonUint(json, ".literalsVersion"), 1, "literals version");
    }

    /// Every listed contract has exactly the literal code hash at the pinned block, the list is
    /// complete (no key in the file goes unchecked), and the addresses equal BaseAddresses.
    function test_contractCodeHashes() public view {
        string[] memory keys = vm.parseJsonKeys(json, ".contracts");
        assertEq(keys.length, CONTRACTS.length, "every contract literal is checked");
        for (uint256 i = 0; i < CONTRACTS.length; i++) {
            address a = _contract(CONTRACTS[i]);
            bytes32 h = _b32(string.concat(".contracts.", CONTRACTS[i], ".codeHash"));
            assertEq(a.codehash, h, CONTRACTS[i]);
        }
        assertEq(_contract("safeL2Singleton"), A.SAFE_L2_SINGLETON);
        assertEq(_contract("safeProxyFactory"), A.SAFE_PROXY_FACTORY);
        assertEq(_contract("safeFallbackHandler"), A.SAFE_FALLBACK_HANDLER);
        assertEq(_contract("rolesMastercopy"), A.ROLES_MASTERCOPY_V2_1_1);
        assertEq(_contract("moduleProxyFactory"), A.MODULE_PROXY_FACTORY);
        assertEq(_contract("universalRouter"), A.UNIVERSAL_ROUTER_2_1_2);
        assertEq(_contract("permit2"), A.PERMIT2);
        assertEq(_contract("weth"), A.WETH);
        assertEq(_contract("usdc"), A.USDC);
        assertEq(_contract("poolWethUsdc500"), A.POOL_WETH_USDC_500);
        assertEq(_contract("v3Factory"), A.V3_FACTORY);
    }

    function test_usdcImplementation() public view {
        bytes32 v = vm.load(A.USDC, _b32(".usdcImplementationSlot"));
        assertEq(address(uint160(uint256(v))), _contract("usdcImplementation"), "USDC proxy points at the literal");
    }

    /// The fixture Safe (made through the same factory and singleton) has the literal proxy code
    /// hash, singleton slot, fallback handler slot and an empty guard slot.
    function test_safeLiterals() public view {
        assertEq(
            keccak256(bytes(IVersioned(A.SAFE_L2_SINGLETON).VERSION())),
            keccak256(bytes(vm.parseJsonString(json, ".safe.version")))
        );
        assertEq(address(safe).codehash, _b32(".safe.proxyRuntimeCodeHash"), "Safe proxy code");
        assertEq(
            address(uint160(uint256(vm.load(address(safe), _b32(".safe.singletonSlot"))))),
            A.SAFE_L2_SINGLETON,
            "singleton slot"
        );
        assertEq(
            address(uint160(uint256(vm.load(address(safe), _b32(".safe.fallbackHandlerSlot"))))),
            A.SAFE_FALLBACK_HANDLER,
            "fallback handler slot"
        );
        assertEq(vm.load(address(safe), _b32(".safe.guardSlot")), bytes32(0), "guard slot empty");
        assertEq(vm.parseJsonUint(json, ".safe.threshold"), 1);
    }

    function test_rolesProxyCode() public view {
        assertEq(address(roles).codehash, _b32(".roles.proxyRuntimeCodeHash"), "Roles proxy code");
        assertEq(
            address(roles).code,
            abi.encodePacked(hex"363d3d373d3d3d363d73", A.ROLES_MASTERCOPY_V2_1_1, hex"5af43d82803e903d91602b57fd5bf3"),
            "minimal proxy of the mastercopy"
        );
    }

    function test_presetIdentities() public view {
        assertEq(_b32(".preset.roleKey"), L_ROLE_KEY, "role key");
        assertEq(_b32(".preset.roleKey"), keccak256(bytes(vm.parseJsonString(json, ".preset.roleKeyPreimage"))));
        assertEq(_b32(".preset.allowanceKey"), L_ALLOWANCE_KEY, "allowance key");
        assertEq(
            _b32(".preset.allowanceKey"), keccak256(bytes(vm.parseJsonString(json, ".preset.allowanceKeyPreimage")))
        );
        assertEq(_addr(".preset.target"), L_ROUTER, "target");
        assertEq(bytes4(vm.parseJsonBytes(json, ".preset.selector")), L_EXECUTE, "selector");
        assertEq(vm.parseJsonUint(json, ".preset.budgetWei"), L_BUDGET, "budget");
        assertEq(vm.parseJsonUint(json, ".preset.conditionCount"), 12, "node count");
        assertEq(_b32(".preset.conditionsHash"), U.conditionsHash(U.demoParams()), "conditions hash");
    }

    function _roleBase() internal view returns (uint256) {
        uint256 slot = vm.parseJsonUint(json, ".roles.rolesMappingSlot");
        return uint256(keccak256(abi.encode(L_ROLE_KEY, slot)));
    }

    /// The storage layout literals, established by reading what the preset writes: membership,
    /// target clearance, and the scope header whose pointer holds exactly the literal bytes.
    function test_storageLayoutAndStoredConditions() public {
        _applyPreset(U.demoParams(), uint48(block.timestamp + 1 days));
        uint256 base = _roleBase();

        uint256 membersOff = vm.parseJsonUint(json, ".roles.roleStructOffsets.members");
        uint256 targetsOff = vm.parseJsonUint(json, ".roles.roleStructOffsets.targets");
        uint256 scopeOff = vm.parseJsonUint(json, ".roles.roleStructOffsets.scopeConfig");

        assertEq(uint256(vm.load(address(roles), keccak256(abi.encode(agent, base + membersOff)))), 1, "member");
        assertEq(uint256(vm.load(address(roles), keccak256(abi.encode(owner, base + membersOff)))), 0, "non-member");

        bytes32 t = vm.load(address(roles), keccak256(abi.encode(L_ROUTER, base + targetsOff)));
        assertEq(uint8(uint256(t)), vm.parseJsonUint(json, ".preset.targetClearance"), "clearance Function");
        assertEq(uint8(uint256(t) >> 8), vm.parseJsonUint(json, ".preset.executionOptions"), "target options None");

        bytes32 key = bytes32(bytes20(L_ROUTER)) | (bytes32(L_EXECUTE) >> 160);
        bytes32 header = vm.load(address(roles), keccak256(abi.encode(key, base + scopeOff)));
        bytes32 mask = _b32(".roles.scopeHeaderPointerMask");
        assertEq(
            header & ~mask, _b32(".roles.scopeHeaderWithoutPointer"), "header: count 12, options None, not wildcarded"
        );
        address pointer = address(uint160(uint256(header & mask)));
        assertEq(pointer.code, vm.parseJsonBytes(json, ".preset.packedConditions"), "stored condition bytes");
        assertEq(pointer.codehash, _b32(".preset.packedConditionsCodeHash"), "stored condition code hash");
    }

    /// The layout check can fail: a wrong mapping slot finds no membership.
    function test_wrongSlotFindsNothing() public {
        _applyPreset(U.demoParams(), uint48(block.timestamp + 1 days));
        uint256 wrong = uint256(keccak256(abi.encode(L_ROLE_KEY, uint256(5))));
        assertEq(uint256(vm.load(address(roles), keccak256(abi.encode(agent, wrong)))), 0);
    }

    /// Each accepted event: its topic is the hash of its signature and occurs in the mastercopy's
    /// code (presence only, not a comparison with a compilation of the source); the list is
    /// complete, and it agrees with the topics the #7 tests use.
    function test_eventTopics() public view {
        string[] memory keys = vm.parseJsonKeys(json, ".events");
        assertEq(keys.length, EVENTS.length, "every event literal is checked");
        bytes memory code = A.ROLES_MASTERCOPY_V2_1_1.code;
        for (uint256 i = 0; i < EVENTS.length; i++) {
            string memory sig = vm.parseJsonString(json, string.concat(".events.", EVENTS[i], ".signature"));
            bytes32 topic = _b32(string.concat(".events.", EVENTS[i], ".topic"));
            assertEq(topic, keccak256(bytes(sig)), EVENTS[i]);
            assertTrue(_contains(code, topic), string.concat("in mastercopy code: ", EVENTS[i]));
        }
        assertEq(_b32(".events.AllowTarget.topic"), RolesEvents.ALLOW_TARGET);
        assertEq(_b32(".events.ScopeFunction.topic"), RolesEvents.SCOPE_FUNCTION);
        assertEq(_b32(".events.SetAllowance.topic"), RolesEvents.SET_ALLOWANCE);
        assertEq(_b32(".events.AssignRoles.topic"), RolesEvents.ASSIGN_ROLES);
        assertFalse(_contains(code, keccak256("ExecutionFromModuleSuccess(address)")), "search can fail");
    }
}
