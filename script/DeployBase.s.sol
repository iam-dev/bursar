// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {IRoles} from "../src/interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../src/interfaces/IPermit2.sol";
import {UniswapV3SingleHopPreset as U} from "../src/presets/UniswapV3SingleHopPreset.sol";
import {DeployPlan as P, DeployChecks} from "./DeployPlan.sol";

interface IGasPriceOracle {
    function getL1FeeUpperBound(uint256 unsignedTxSize) external view returns (uint256);
}

/// #9 Entry points of script/deploy-base.sh. Every function here only reads: it builds the plan,
/// checks it against a manifest file, checks chain state, or writes a JSON file. No function
/// broadcasts; the launcher sends the manifest's calldata itself, one transaction at a time.
/// Do not run these by hand: the launcher decides which endpoint each one talks to.
contract DeployBase is Script, DeployChecks {
    /// Salt nonces of the demo deployment. A different salt is a different plan and needs a new
    /// approval by the builder.
    uint256 internal constant SAFE_SALT = uint256(keccak256("bursar.demo.base.safe.1"));
    uint256 internal constant MODULE_SALT = uint256(keccak256("bursar.demo.base.roles.1"));
    address internal constant GAS_PRICE_ORACLE = 0x420000000000000000000000000000000000000F;

    // ---- manifest ----

    /// Writes the manifest for the given inputs after running the pre-checks at the current block.
    function plan(
        address owner,
        address agent,
        uint256 permit2Expiry,
        uint256 fundingWei,
        uint256 maxFeePerGas,
        string calldata commit,
        string calldata out
    ) external {
        require(permit2Expiry <= type(uint48).max, "expiry");
        P.Inputs memory i =
            P.Inputs(owner, agent, SAFE_SALT, MODULE_SALT, uint48(permit2Expiry), fundingWei, maxFeePerGas);
        preChecks(i);
        vm.writeFile(out, _manifestJson(i, commit));
        console2.log("manifest hash:");
        console2.logBytes32(P.hash(i, commit));
    }

    function _manifestJson(P.Inputs memory i, string memory commit) internal view returns (string memory j) {
        U.Params memory p = U.demoParams();
        address safe = P.predictSafe(i);
        P.Tx[] memory t = P.txs(i);
        uint256 gasTotal = P.gasLimitTotal(t);
        j = string.concat(
            '{\n  "network": "base-mainnet",\n  "chainId": "',
            vm.toString(A.CHAIN_ID),
            '",\n  "commit": "',
            commit,
            '",\n  "manifestHash": "',
            vm.toString(P.hash(i, commit)),
            '",\n  "owner": "',
            vm.toString(i.owner),
            '",\n  "agent": "',
            vm.toString(i.agent)
        );
        j = string.concat(
            j,
            '",\n  "safeSaltNonce": "',
            vm.toString(i.safeSaltNonce),
            '",\n  "moduleSaltNonce": "',
            vm.toString(i.moduleSaltNonce),
            '",\n  "predictedSafe": "',
            vm.toString(safe),
            '",\n  "predictedRoles": "',
            vm.toString(P.predictRoles(i, safe)),
            '",\n  "permit2Expiry": "',
            vm.toString(uint256(i.permit2Expiry)),
            '",\n  "fundingWei": "',
            vm.toString(i.fundingWei)
        );
        j = string.concat(
            j,
            '",\n  "maxFeePerGasWei": "',
            vm.toString(i.maxFeePerGas),
            '",\n  "gasLimitTotal": "',
            vm.toString(gasTotal),
            '",\n  "maxL2GasSpendWei": "',
            vm.toString(gasTotal * i.maxFeePerGas),
            '",\n  "preset": {"roleKey": "',
            vm.toString(p.roleKey),
            '", "allowanceKey": "',
            vm.toString(p.allowanceKey)
        );
        j = string.concat(
            j,
            '", "tokenIn": "',
            vm.toString(p.tokenIn),
            '", "tokenOut": "',
            vm.toString(p.tokenOut),
            '", "fee": "',
            vm.toString(uint256(p.fee)),
            '", "floorX36": "',
            vm.toString(p.floorX36),
            '", "authorizedInputWei": "',
            vm.toString(uint256(p.budget)),
            '", "conditionsHash": "',
            vm.toString(U.conditionsHash(p)),
            '"},\n  "transactions": ['
        );
        for (uint256 k = 0; k < t.length; k++) {
            j = string.concat(
                j,
                k == 0 ? "\n" : ",\n",
                '    {"step": ',
                vm.toString(k + 1),
                ', "to": "',
                vm.toString(t[k].to),
                '", "valueWei": "',
                vm.toString(t[k].value),
                '", "gasLimit": "',
                vm.toString(t[k].gasLimit),
                '", "data": "',
                vm.toString(t[k].data),
                '"}'
            );
        }
        j = string.concat(j, "\n  ]\n}\n");
    }

    /// Reads the inputs from a manifest and stops unless the plan rebuilt from them (addresses,
    /// calls, gas limits, hash) is byte for byte the file's. Nothing is recomputed from the clock.
    function _load(string memory path) internal view returns (P.Inputs memory i) {
        string memory j = vm.readFile(path);
        i = P.Inputs(
            vm.parseJsonAddress(j, ".owner"),
            vm.parseJsonAddress(j, ".agent"),
            vm.parseJsonUint(j, ".safeSaltNonce"),
            vm.parseJsonUint(j, ".moduleSaltNonce"),
            uint48(vm.parseJsonUint(j, ".permit2Expiry")),
            vm.parseJsonUint(j, ".fundingWei"),
            vm.parseJsonUint(j, ".maxFeePerGasWei")
        );
        string memory commit = vm.parseJsonString(j, ".commit");
        require(
            keccak256(bytes(_manifestJson(i, commit))) == keccak256(bytes(j)),
            "manifest: file differs from the plan rebuilt from its inputs"
        );
        require(vm.parseJsonUint(j, ".chainId") == block.chainid, "manifest: chain ID");
    }

    /// Stops unless the manifest is self-consistent and has the hash the operator approved.
    function requireHash(string calldata manifest, bytes32 approved) external view {
        P.Inputs memory i = _load(manifest);
        string memory commit = vm.parseJsonString(vm.readFile(manifest), ".commit");
        require(P.hash(i, commit) == approved, "manifest: hash differs from the approved hash");
    }

    // ---- checks ----

    /// Pre-checks at the current block, and the owner's balance against funding plus the maximum
    /// L2 gas spend plus twice the estimated L1 data fee. `requireBalance` is false in rehearsal.
    function pre(string calldata manifest, bool requireBalance) external view {
        P.Inputs memory i = _load(manifest);
        preChecks(i);
        require(block.basefee <= i.maxFeePerGas, "precheck: base fee is above the manifest's fee cap");
        P.Tx[] memory t = P.txs(i);
        uint256 l1;
        for (uint256 k = 0; k < t.length; k++) {
            l1 += IGasPriceOracle(GAS_PRICE_ORACLE).getL1FeeUpperBound(t[k].data.length + 120);
        }
        uint256 maxL2 = P.gasLimitTotal(t) * i.maxFeePerGas;
        uint256 required = i.fundingWei + maxL2 + 2 * l1;
        console2.log("pre-checks passed at block", block.number);
        console2.log("spot price, USDC per WETH (not an execution price):", spotPriceX36() / 1e24);
        console2.log("base fee, wei per gas:", block.basefee);
        console2.log("fee cap, wei per gas:", i.maxFeePerGas);
        console2.log("funding, wei:", i.fundingWei);
        console2.log("maximum L2 execution expenditure, wei (gas limits x fee cap; capped):", maxL2);
        console2.log("L1 data fee, wei (estimate from the gas price oracle; NOT capped):", l1);
        console2.log(
            "owner balance required, wei (funding + max L2 + 2 x L1 estimate; not a strict cap on total cost):",
            required
        );
        console2.log("owner balance, wei:", i.owner.balance);
        console2.log(i.owner.balance >= required ? "owner balance: SUFFICIENT" : "owner balance: NOT SUFFICIENT");
        if (requireBalance) require(i.owner.balance >= required, "precheck: owner balance");
    }

    function check(string calldata manifest, uint256 step) external view {
        checkAfter(_load(manifest), step);
        console2.log("state check passed after step", step, "at block", block.number);
    }

    /// `logsPath`: {"logs": [{"topics": [...], "data": "0x.."}, ...]}, every log the Roles module
    /// emitted since its creation block, in order (collected by the launcher).
    function gate(string calldata manifest, string calldata logsPath, bool afterMembership) external view {
        P.Inputs memory i = _load(manifest);
        string memory j = vm.readFile(logsPath);
        uint256 n = vm.parseJsonUint(j, ".count");
        EvLog[] memory logs = new EvLog[](n);
        for (uint256 k = 0; k < n; k++) {
            string memory at = string.concat(".logs[", vm.toString(k), "]");
            logs[k] = EvLog(
                vm.parseJsonBytes32Array(j, string.concat(at, ".topics")),
                vm.parseJsonBytes(j, string.concat(at, ".data"))
            );
        }
        checkRolesLogs(i, logs, afterMembership);
        // Before membership the full state is checked again at this block; afterwards the
        // launcher's own state check for the step it is at covers it.
        if (!afterMembership) checkAfter(i, P.MEMBERSHIP_STEP - 1);
        console2.log(
            afterMembership ? "Roles events after membership: exactly the expected" : "pre-membership gate passed:",
            n,
            "Roles events, block",
            block.number
        );
    }

    /// Calldata of the 0.01 WETH positive control (rehearsal fork only).
    function control(string calldata manifest, string calldata out) external {
        P.Inputs memory i = _load(manifest);
        U.Params memory p = U.demoParams();
        uint256 amountIn = 0.01 ether;
        bytes memory data = U.swapCalldata(
            p, P.predictSafe(i), amountIn, amountIn * p.floorX36 / 1e36, p.floorX36, block.timestamp + 1 hours
        );
        vm.writeFile(out, vm.toString(data));
    }

    /// Final read-back at the current block: every state check, the dependency fingerprints, and
    /// the observed values written as strings for the deployment record.
    function readback(string calldata manifest, string calldata out) external {
        P.Inputs memory i = _load(manifest);
        checkDependencies();
        checkAfter(i, P.STEPS);
        address safe = P.predictSafe(i);
        address roles = P.predictRoles(i, safe);
        string memory j = string.concat(
            '{\n  "blockNumber": "',
            vm.toString(block.number),
            '",\n  "timestamp": "',
            vm.toString(block.timestamp),
            '",\n',
            _rbSafe(i, safe, roles),
            _rbRoles(safe, roles),
            _rbAllowance(roles),
            _rbApprovals(i, safe),
            _rbDependencies(),
            "\n}\n"
        );
        vm.writeFile(out, j);
        console2.log("read-back passed at block", block.number);
    }

    // The values below are those checkAfter has just required; they are written, not re-derived.
    function _rbSafe(P.Inputs memory i, address safe, address roles) internal view returns (string memory) {
        return string.concat(
            '  "safe": {"address": "',
            vm.toString(safe),
            '", "owners": ["',
            vm.toString(i.owner),
            '"], "threshold": "1", "modules": ["',
            vm.toString(roles),
            '"], "guard": "',
            vm.toString(address(0)),
            '", "fallbackHandler": "',
            vm.toString(A.SAFE_FALLBACK_HANDLER),
            '", "singleton": "',
            vm.toString(A.SAFE_L2_SINGLETON),
            '", "proxyCodeHash": "',
            vm.toString(safe.codehash),
            '"},\n  "agent": {"address": "',
            vm.toString(i.agent),
            '", "codeLength": "',
            vm.toString(i.agent.code.length),
            '", "isSafeOwner": false, "isSafeModule": false},\n'
        );
    }

    function _rbRoles(address safe, address roles) internal view returns (string memory) {
        return string.concat(
            '  "roles": {"address": "',
            vm.toString(roles),
            '", "owner": "',
            vm.toString(safe),
            '", "avatar": "',
            vm.toString(safe),
            '", "target": "',
            vm.toString(safe),
            '", "mastercopy": "',
            vm.toString(A.ROLES_MASTERCOPY_V2_1_1),
            '", "proxyCodeHash": "',
            vm.toString(roles.codehash),
            '", "agentIsEnabledModule": true, "agentDefaultRole": "',
            vm.toString(bytes32(0)),
            '"},\n'
        );
    }

    function _rbAllowance(address roles) internal view returns (string memory) {
        bytes32 key = U.demoParams().allowanceKey;
        (uint128 refill, uint128 maxRefill, uint64 period, uint128 balance, uint64 timestamp) =
            IRoles(roles).allowances(key);
        return string.concat(
            '  "allowance": {"key": "',
            vm.toString(key),
            '", "refill": "',
            vm.toString(uint256(refill)),
            '", "maxRefill": "',
            vm.toString(uint256(maxRefill)),
            '", "period": "',
            vm.toString(uint256(period)),
            '", "balance": "',
            vm.toString(uint256(balance)),
            '", "timestamp": "',
            vm.toString(uint256(timestamp)),
            '"},\n'
        );
    }

    function _rbApprovals(P.Inputs memory i, address safe) internal view returns (string memory) {
        U.Params memory p = U.demoParams();
        (uint160 amount, uint48 expiration, uint48 nonce) = IPermit2(A.PERMIT2).allowance(safe, p.tokenIn, U.ROUTER);
        return string.concat(
            '  "approvals": {"erc20AllowanceToPermit2": "',
            vm.toString(IERC20(p.tokenIn).allowance(safe, A.PERMIT2)),
            '", "permit2Amount": "',
            vm.toString(uint256(amount)),
            '", "permit2Expiration": "',
            vm.toString(uint256(expiration)),
            '", "permit2Nonce": "',
            vm.toString(uint256(nonce)),
            '"},\n  "funding": {"expectedSafeWethWei": "',
            vm.toString(i.fundingWei),
            '", "observedSafeWethWei": "',
            vm.toString(IERC20(A.WETH).balanceOf(safe)),
            '"},\n'
        );
    }

    function _rbDependencies() internal view returns (string memory j) {
        j = '  "dependencies": [';
        Fingerprint[] memory f = fingerprints();
        for (uint256 k = 0; k < f.length; k++) {
            j = string.concat(
                j,
                k == 0 ? "\n" : ",\n",
                '    {"name": "',
                f[k].name,
                '", "address": "',
                vm.toString(f[k].addr),
                '", "expectedCodeHash": "',
                vm.toString(f[k].expectedCodeHash),
                '", "observedCodeHash": "',
                vm.toString(f[k].addr.codehash),
                '"}'
            );
        }
        j = string.concat(j, "\n  ]");
    }
}
