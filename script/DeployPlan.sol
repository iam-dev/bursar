// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CommonBase} from "forge-std/Base.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {ISafe, ISafeProxyFactory} from "../src/interfaces/ISafe.sol";
import {IRoles, IModuleProxyFactory} from "../src/interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../src/interfaces/IPermit2.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";

interface IDeployReads {
    function proxyCreationCode() external view returns (bytes memory);
    function VERSION() external view returns (string memory);
    function getModulesPaginated(address start, uint256 pageSize) external view returns (address[] memory, address);
    function defaultRoles(address module) external view returns (bytes32);
    function getPool(address a, address b, uint24 fee) external view returns (address);
    function token0() external view returns (address);
    function token1() external view returns (address);
    function fee() external view returns (uint24);
    function decimals() external view returns (uint8);
    function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool);
    function deposit() external payable;
}

/// #9 The deployment plan: eleven transactions from the owner key that create the demo Safe and
/// its Roles module, apply the #7 preset unchanged and fund the Safe last. Everything here is a
/// function of `Inputs` and of code already on Base; nothing depends on the clock.
library DeployPlan {
    struct Inputs {
        address owner;
        address agent;
        uint256 safeSaltNonce;
        uint256 moduleSaltNonce;
        /// Absolute Permit2 expiry, fixed when the plan is made.
        uint48 permit2Expiry;
        /// WETH sent to the Safe by the last two transactions.
        uint256 fundingWei;
        /// Fee cap per unit of L2 gas, for every transaction.
        uint256 maxFeePerGas;
    }

    struct Tx {
        address to;
        uint256 value;
        bytes data;
        uint256 gasLimit;
    }

    uint256 internal constant STEPS = 11;
    /// Last permission transaction (assignRoles). The pre-membership gate runs before it.
    uint256 internal constant MEMBERSHIP_STEP = 9;

    function safeInitializer(address owner) internal pure returns (bytes memory) {
        address[] memory owners = new address[](1);
        owners[0] = owner;
        return abi.encodeCall(
            ISafe.setup, (owners, 1, address(0), "", A.SAFE_FALLBACK_HANDLER, address(0), 0, payable(address(0)))
        );
    }

    function rolesInitializer(address safe) internal pure returns (bytes memory) {
        return abi.encodeWithSignature("setUp(bytes)", abi.encode(safe, safe, safe));
    }

    /// CREATE2 address of SafeProxyFactory.createProxyWithNonce (Safe 1.4.1).
    function predictSafe(Inputs memory i) internal view returns (address) {
        bytes32 salt = keccak256(abi.encodePacked(keccak256(safeInitializer(i.owner)), i.safeSaltNonce));
        bytes memory init = abi.encodePacked(
            IDeployReads(A.SAFE_PROXY_FACTORY).proxyCreationCode(), uint256(uint160(A.SAFE_L2_SINGLETON))
        );
        return _create2(A.SAFE_PROXY_FACTORY, salt, keccak256(init));
    }

    /// Runtime code of the EIP-1167 minimal proxy the module factory deploys for the mastercopy.
    function rolesProxyCode() internal pure returns (bytes memory) {
        return
            abi.encodePacked(hex"363d3d373d3d3d363d73", A.ROLES_MASTERCOPY_V2_1_1, hex"5af43d82803e903d91602b57fd5bf3");
    }

    /// CREATE2 address of ModuleProxyFactory.deployModule.
    function predictRoles(Inputs memory i, address safe) internal pure returns (address) {
        bytes32 salt = keccak256(abi.encodePacked(keccak256(rolesInitializer(safe)), i.moduleSaltNonce));
        bytes memory init = abi.encodePacked(hex"602d8060093d393df3", rolesProxyCode());
        return _create2(A.MODULE_PROXY_FACTORY, salt, keccak256(init));
    }

    function _create2(address deployer, bytes32 salt, bytes32 initHash) private pure returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), deployer, salt, initHash)))));
    }

    /// Safe.execTransaction calldata for a call made by the Safe, authorised by its single owner
    /// with a pre-validated signature (r = owner, s = 0, v = 1; valid because the owner sends it).
    function safeTx(address owner, address to, bytes memory data) internal pure returns (bytes memory) {
        bytes memory sig = abi.encodePacked(uint256(uint160(owner)), uint256(0), uint8(1));
        return abi.encodeCall(ISafe.execTransaction, (to, 0, data, 0, 0, 0, 0, address(0), payable(address(0)), sig));
    }

    /// The eleven transactions, in order. Gas limits are fixed (about twice the gas measured on
    /// the pinned fork, test/DeployBase.t.sol), so the maximum L2 spend is known in advance.
    function txs(Inputs memory i) internal view returns (Tx[] memory t) {
        address safe = predictSafe(i);
        address roles = predictRoles(i, safe);
        U.OwnerCall[] memory calls = U.ownerCalls(U.demoParams(), roles, i.agent, i.permit2Expiry);
        require(calls.length == 6, "preset: six owner calls expected");

        t = new Tx[](STEPS);
        t[0] = Tx(
            A.SAFE_PROXY_FACTORY,
            0,
            abi.encodeCall(
                ISafeProxyFactory.createProxyWithNonce, (A.SAFE_L2_SINGLETON, safeInitializer(i.owner), i.safeSaltNonce)
            ),
            600_000
        );
        t[1] = Tx(
            A.MODULE_PROXY_FACTORY,
            0,
            abi.encodeCall(
                IModuleProxyFactory.deployModule, (A.ROLES_MASTERCOPY_V2_1_1, rolesInitializer(safe), i.moduleSaltNonce)
            ),
            500_000
        );
        t[2] = Tx(safe, 0, safeTx(i.owner, safe, abi.encodeCall(ISafe.enableModule, (roles))), 250_000);
        uint256[6] memory limits = [uint256(250_000), 250_000, 250_000, 250_000, 1_500_000, 400_000];
        for (uint256 k = 0; k < 6; k++) {
            t[3 + k] = Tx(safe, 0, safeTx(i.owner, calls[k].to, calls[k].data), limits[k]);
        }
        t[9] = Tx(A.WETH, i.fundingWei, abi.encodeCall(IDeployReads.deposit, ()), 150_000);
        t[10] = Tx(A.WETH, 0, abi.encodeCall(IERC20.transfer, (safe, i.fundingWei)), 150_000);
    }

    function gasLimitTotal(Tx[] memory t) internal pure returns (uint256 total) {
        for (uint256 k = 0; k < t.length; k++) {
            total += t[k].gasLimit;
        }
    }

    /// Hash the builder authorises: the inputs, the predicted addresses, the preset parameters,
    /// the ordered calls with their gas limits, and the source commit the plan was made from.
    function hash(Inputs memory i, string memory commit) internal view returns (bytes32) {
        address safe = predictSafe(i);
        return keccak256(abi.encode(A.CHAIN_ID, i, safe, predictRoles(i, safe), U.demoParams(), txs(i), commit));
    }
}

/// #9 Every check of the deployment, as view code shared by the script and the fork tests.
/// A failed check reverts with a message that names it; nothing here sends a transaction.
abstract contract DeployChecks is CommonBase {
    struct Fingerprint {
        string name;
        address addr;
        bytes32 expectedCodeHash;
    }

    struct EvLog {
        bytes32[] topics;
        bytes data;
    }

    // Safe 1.4.1 storage slots: keccak256("guard_manager.guard.address"),
    // keccak256("fallback_manager.handler.address").
    bytes32 internal constant SAFE_GUARD_SLOT = 0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8;
    bytes32 internal constant SAFE_FALLBACK_SLOT = 0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5;
    /// FiatTokenProxy implementation slot: keccak256("org.zeppelinos.proxy.implementation").
    bytes32 internal constant USDC_IMPL_SLOT = 0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3;
    address internal constant SENTINEL = address(1);

    // Observed at the pinned fork block the tests run against (BaseAddresses.FORK_BLOCK).
    bytes32 internal constant SAFE_PROXY_CODEHASH = 0xd7d408ebcd99b2b70be43e20253d6d92a8ea8fab29bd3be7f55b10032331fb4c;
    bytes32 internal constant SAFE_PROXY_CREATION_CODEHASH =
        0x1856e0ee08399d74e0ea0b03adca210aeade6f748969ac023cdcb4dd62dcaf5f;
    address internal constant USDC_IMPLEMENTATION = 0x2Ce6311ddAE708829bc0784C967b7d77D19FD779;

    bytes32 internal constant T_OWNERSHIP_TRANSFERRED = keccak256("OwnershipTransferred(address,address)");
    bytes32 internal constant T_ROLES_MOD_SETUP = keccak256("RolesModSetup(address,address,address,address)");
    bytes32 internal constant T_INITIALIZED = keccak256("Initialized(uint64)");
    bytes32 internal constant T_SET_ALLOWANCE =
        keccak256("SetAllowance(bytes32,uint128,uint128,uint128,uint64,uint64)");
    bytes32 internal constant T_SCOPE_TARGET = keccak256("ScopeTarget(bytes32,address)");
    bytes32 internal constant T_SCOPE_FUNCTION =
        keccak256("ScopeFunction(bytes32,address,bytes4,(uint8,uint8,uint8,bytes)[],uint8)");
    bytes32 internal constant T_ENABLED_MODULE = keccak256("EnabledModule(address)");
    bytes32 internal constant T_ASSIGN_ROLES = keccak256("AssignRoles(address,bytes32[],bool[])");

    /// Dependencies with the code hash observed at the pinned fork block. A proxy's own code hash
    /// (USDC) and its implementation are separate entries. Not a source-to-bytecode claim.
    function fingerprints() public pure returns (Fingerprint[] memory f) {
        f = new Fingerprint[](12);
        f[0] = Fingerprint(
            "Safe L2 singleton 1.4.1",
            A.SAFE_L2_SINGLETON,
            0xb1f926978a0f44a2c0ec8fe822418ae969bd8c3f18d61e5103100339894f81ff
        );
        f[1] = Fingerprint(
            "Safe proxy factory",
            A.SAFE_PROXY_FACTORY,
            0x50c3cdc4074750a7a974204a716c999edd37482f907608d960b2b025ee0b3317
        );
        f[2] = Fingerprint(
            "Safe fallback handler",
            A.SAFE_FALLBACK_HANDLER,
            0x7c6007a5d711cea8dfd5d91f5940ec29c7f200fe511eb1fc1397b367af3c42f9
        );
        f[3] = Fingerprint(
            "Roles mastercopy v2.1.1",
            A.ROLES_MASTERCOPY_V2_1_1,
            0x471d8b3b419f1eb955230c0326c8812176df49bf3c7b414a563fda5a3c6c10b6
        );
        f[4] = Fingerprint(
            "Module proxy factory",
            A.MODULE_PROXY_FACTORY,
            0x01623cbcf010a1c326230f1b2d5f48a66b440232ee49096102bc84967dc5f21e
        );
        f[5] = Fingerprint(
            "Universal Router 2.1.2",
            A.UNIVERSAL_ROUTER_2_1_2,
            0x816c75fe7f6ccf8fe8b14825091e8dff301fe7ffd4b962f89b2981a747facc08
        );
        f[6] = Fingerprint("Permit2", A.PERMIT2, 0xa67739abc3ede9dbdc0491636c67d6a14ac07fab9030c3f509b1eb7b11dff8ed);
        f[7] = Fingerprint("WETH", A.WETH, 0x8a3a1f6a9f9dce633117adee5b458245835a8645a8c8726a26382a4622508b1c);
        f[8] = Fingerprint("USDC proxy", A.USDC, 0xa6705a10bb756b5dea144591118be77d7af0c3eee3bf2dfe2583dcb0364fefab);
        f[9] = Fingerprint(
            "USDC implementation",
            USDC_IMPLEMENTATION,
            0x11b75a237997ab8328f65b2d5a55c10f0346d0a175741ed42ddf4f2c66b9e873
        );
        f[10] = Fingerprint(
            "Uniswap v3 WETH/USDC 0.05% pool",
            A.POOL_WETH_USDC_500,
            0xcd06f61c6db6a1d8317548aaaa0aa83254624aec741534c51815810e977587ae
        );
        f[11] = Fingerprint(
            "Uniswap v3 factory", A.V3_FACTORY, 0x95707a4ac71f20181a63ef7d180e3c625be5d20fc8f6f980befa966bad568132
        );
    }

    /// Dependency identity beyond code hashes: versions, proxy targets, pool wiring, decimals.
    function checkDependencies() public view {
        Fingerprint[] memory f = fingerprints();
        for (uint256 k = 0; k < f.length; k++) {
            require(f[k].addr.codehash == f[k].expectedCodeHash, string.concat("fingerprint: ", f[k].name));
        }
        require(
            keccak256(bytes(IDeployReads(A.SAFE_L2_SINGLETON).VERSION())) == keccak256("1.4.1"),
            "fingerprint: Safe version"
        );
        require(
            keccak256(IDeployReads(A.SAFE_PROXY_FACTORY).proxyCreationCode()) == SAFE_PROXY_CREATION_CODEHASH,
            "fingerprint: Safe proxy creation code"
        );
        require(_addressAt(A.USDC, USDC_IMPL_SLOT) == USDC_IMPLEMENTATION, "fingerprint: USDC implementation");
        require(IDeployReads(A.WETH).decimals() == 18, "fingerprint: WETH decimals");
        require(IDeployReads(A.USDC).decimals() == 6, "fingerprint: USDC decimals");
        IDeployReads pool = IDeployReads(A.POOL_WETH_USDC_500);
        require(
            IDeployReads(A.V3_FACTORY).getPool(A.WETH, A.USDC, 500) == A.POOL_WETH_USDC_500, "fingerprint: pool address"
        );
        require(
            pool.token0() == A.WETH && pool.token1() == A.USDC && pool.fee() == 500, "fingerprint: pool pair and fee"
        );
    }

    /// Spot price of the pool as USDC base units per WETH base unit, times 10^36 (the unit of the
    /// preset's floor). A spot price is not an execution price.
    function spotPriceX36() public view returns (uint256) {
        (uint160 sqrtPriceX96,,,,,,) = IDeployReads(A.POOL_WETH_USDC_500).slot0();
        return (((uint256(sqrtPriceX96) * sqrtPriceX96) >> 96) * 1e36) >> 96;
    }

    /// Everything that must hold before the first transaction, except the owner's balance and
    /// the comparison of two RPC endpoints (script/deploy-base.sh).
    function preChecks(DeployPlan.Inputs memory i) public view {
        require(block.chainid == A.CHAIN_ID, "precheck: chain ID is not 8453");
        checkDependencies();
        address safe = DeployPlan.predictSafe(i);
        address roles = DeployPlan.predictRoles(i, safe);
        require(i.owner != address(0) && i.owner.code.length == 0, "precheck: owner");
        require(i.agent != address(0), "precheck: agent is the zero address");
        require(i.agent != i.owner, "precheck: agent equals owner");
        require(i.agent != safe && i.agent != roles, "precheck: agent equals a predicted address");
        require(i.agent.code.length == 0, "precheck: agent has code");
        require(safe.code.length == 0 && vm.getNonce(safe) == 0, "precheck: predicted Safe address is in use");
        require(roles.code.length == 0 && vm.getNonce(roles) == 0, "precheck: predicted Roles address is in use");
        require(i.permit2Expiry > block.timestamp + 1 days, "precheck: Permit2 expiry too close");
        require(i.fundingWei > 0 && i.maxFeePerGas > 0, "precheck: funding or fee cap is zero");
        require(spotPriceX36() >= U.demoParams().floorX36, "precheck: pool spot price is below the floor");
    }

    /// State expected once transactions 1..`step` are confirmed, read at the current block.
    function checkAfter(DeployPlan.Inputs memory i, uint256 step) public view {
        require(step >= 1 && step <= DeployPlan.STEPS, "check: step");
        U.Params memory p = U.demoParams();
        address safeAddr = DeployPlan.predictSafe(i);
        address rolesAddr = DeployPlan.predictRoles(i, safeAddr);
        ISafe safe = ISafe(safeAddr);
        IRoles roles = IRoles(rolesAddr);

        // The Safe: a proxy of the singleton, one owner, threshold 1, no guard, expected handler.
        require(safeAddr.codehash == SAFE_PROXY_CODEHASH, "check: Safe proxy code");
        require(_addressAt(safeAddr, bytes32(0)) == A.SAFE_L2_SINGLETON, "check: Safe singleton");
        address[] memory owners = safe.getOwners();
        require(owners.length == 1 && owners[0] == i.owner, "check: Safe owners");
        require(safe.getThreshold() == 1, "check: Safe threshold");
        require(_addressAt(safeAddr, SAFE_GUARD_SLOT) == address(0), "check: Safe guard is set");
        require(_addressAt(safeAddr, SAFE_FALLBACK_SLOT) == A.SAFE_FALLBACK_HANDLER, "check: Safe fallback handler");
        (address[] memory modules, address next) = IDeployReads(safeAddr).getModulesPaginated(SENTINEL, 10);
        require(next == SENTINEL, "check: Safe module list is longer than expected");
        if (step < 3) {
            require(modules.length == 0, "check: Safe has a module before enableModule");
        } else {
            require(modules.length == 1 && modules[0] == rolesAddr, "check: Safe module list");
        }

        // The agent: an address without code and without authority over the Safe.
        require(i.agent.code.length == 0, "check: agent has code");
        require(!safe.isModuleEnabled(i.agent), "check: agent is a Safe module");

        if (step >= 2) {
            require(keccak256(rolesAddr.code) == keccak256(DeployPlan.rolesProxyCode()), "check: Roles proxy code");
            require(
                roles.owner() == safeAddr && roles.avatar() == safeAddr && roles.target() == safeAddr,
                "check: Roles owner, avatar or target"
            );
            require(IDeployReads(rolesAddr).defaultRoles(i.agent) == bytes32(0), "check: agent has a default role");
            require(
                roles.isModuleEnabled(i.agent) == (step >= DeployPlan.MEMBERSHIP_STEP), "check: agent membership state"
            );
        }
        if (step >= 4) {
            require(IERC20(p.tokenIn).allowance(safeAddr, A.PERMIT2) == p.budget, "check: ERC-20 approval");
        }
        if (step >= 5) {
            (uint160 amount, uint48 expiration, uint48 nonce) =
                IPermit2(A.PERMIT2).allowance(safeAddr, p.tokenIn, U.ROUTER);
            require(amount == p.budget && expiration == i.permit2Expiry && nonce == 0, "check: Permit2 approval");
        }
        if (step >= 6) {
            (uint128 refill, uint128 maxRefill, uint64 period, uint128 balance, uint64 timestamp) =
                roles.allowances(p.allowanceKey);
            require(
                refill == 0 && maxRefill == type(uint128).max && period == 0 && balance == p.budget && timestamp > 0,
                "check: Roles allowance record"
            );
        }
        if (step == 10) {
            require(IERC20(A.WETH).balanceOf(i.owner) >= i.fundingWei, "check: owner WETH after deposit");
        }
        require(IERC20(A.WETH).balanceOf(safeAddr) == (step >= 11 ? i.fundingWei : 0), "check: Safe WETH balance");
    }

    /// The logs the Roles module must have emitted since its creation, and no others: three from
    /// its setup, then SetAllowance, ScopeTarget, ScopeFunction; with `afterMembership`, also
    /// EnabledModule and AssignRoles for the agent. Each is compared in full with the value the
    /// plan implies. (SetAllowance carries the block time; it is compared with the stored record.)
    function checkRolesLogs(DeployPlan.Inputs memory i, EvLog[] memory logs, bool afterMembership) public view {
        U.Params memory p = U.demoParams();
        address safe = DeployPlan.predictSafe(i);
        IRoles roles = IRoles(DeployPlan.predictRoles(i, safe));
        require(logs.length == (afterMembership ? 8 : 6), "logs: unexpected number of Roles events");

        bytes32 safeWord = bytes32(uint256(uint160(safe)));
        _expect(logs[0], _topics3(T_OWNERSHIP_TRANSFERRED, bytes32(0), safeWord), "", "OwnershipTransferred");
        bytes32[] memory setup = new bytes32[](4);
        setup[0] = T_ROLES_MOD_SETUP;
        setup[1] = bytes32(uint256(uint160(A.MODULE_PROXY_FACTORY)));
        setup[2] = safeWord;
        setup[3] = safeWord;
        _expect(logs[1], setup, abi.encode(safe), "RolesModSetup");
        _expect(logs[2], _topics1(T_INITIALIZED), abi.encode(uint64(1)), "Initialized");

        (,,,, uint64 timestamp) = roles.allowances(p.allowanceKey);
        _expect(
            logs[3],
            _topics1(T_SET_ALLOWANCE),
            abi.encode(p.allowanceKey, p.budget, type(uint128).max, uint128(0), uint64(0), timestamp),
            "SetAllowance"
        );
        _expect(logs[4], _topics1(T_SCOPE_TARGET), abi.encode(p.roleKey, U.ROUTER), "ScopeTarget");
        _expect(
            logs[5],
            _topics1(T_SCOPE_FUNCTION),
            abi.encode(p.roleKey, U.ROUTER, U.EXECUTE_SELECTOR, U.conditions(p), uint8(0)),
            "ScopeFunction"
        );
        if (afterMembership) {
            bytes32[] memory keys = new bytes32[](1);
            keys[0] = p.roleKey;
            bool[] memory member = new bool[](1);
            member[0] = true;
            _expect(logs[6], _topics1(T_ENABLED_MODULE), abi.encode(i.agent), "EnabledModule");
            _expect(logs[7], _topics1(T_ASSIGN_ROLES), abi.encode(i.agent, keys, member), "AssignRoles");
        }
    }

    function _expect(EvLog memory log, bytes32[] memory topics, bytes memory data, string memory name) private pure {
        require(
            keccak256(abi.encode(log.topics)) == keccak256(abi.encode(topics))
                && keccak256(log.data) == keccak256(data),
            string.concat("logs: unexpected Roles event where ", name, " was expected")
        );
    }

    function _topics1(bytes32 a) private pure returns (bytes32[] memory t) {
        t = new bytes32[](1);
        t[0] = a;
    }

    function _topics3(bytes32 a, bytes32 b, bytes32 c) private pure returns (bytes32[] memory t) {
        t = new bytes32[](3);
        t[0] = a;
        t[1] = b;
        t[2] = c;
    }

    function _addressAt(address target, bytes32 slot) internal view returns (address) {
        return address(uint160(uint256(vm.load(target, slot))));
    }
}
