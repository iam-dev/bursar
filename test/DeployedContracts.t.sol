// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";

interface IV3Pool {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function fee() external view returns (uint24);
}

interface IV3Factory {
    function getPool(address, address, uint24) external view returns (address);
}

/// #4.2: the contracts the spike relies on are the ones recorded in the spec, at the pinned block.
/// Codehashes were read on 4 Dec 2026 at block 65,890,000 (keccak256 of the runtime code).
contract DeployedContractsTest is Test {
    bytes32 constant ROLES_MASTERCOPY_CODEHASH = 0x471d8b3b419f1eb955230c0326c8812176df49bf3c7b414a563fda5a3c6c10b6;
    bytes32 constant UNIVERSAL_ROUTER_CODEHASH = 0x816c75fe7f6ccf8fe8b14825091e8dff301fe7ffd4b962f89b2981a747facc08;
    bytes32 constant MODULE_PROXY_FACTORY_CODEHASH = 0x01623cbcf010a1c326230f1b2d5f48a66b440232ee49096102bc84967dc5f21e;
    bytes32 constant SAFE_L2_SINGLETON_CODEHASH = 0xb1f926978a0f44a2c0ec8fe822418ae969bd8c3f18d61e5103100339894f81ff;
    bytes32 constant SAFE_PROXY_FACTORY_CODEHASH = 0x50c3cdc4074750a7a974204a716c999edd37482f907608d960b2b025ee0b3317;
    bytes32 constant PERMIT2_CODEHASH = 0xa67739abc3ede9dbdc0491636c67d6a14ac07fab9030c3f509b1eb7b11dff8ed;

    function setUp() public {
        vm.createSelectFork("base", A.FORK_BLOCK);
    }

    function test_chainId() public view {
        assertEq(block.chainid, A.CHAIN_ID);
    }

    function test_codeExistsAtEveryAddress() public view {
        address[11] memory addrs = [
            A.ROLES_MASTERCOPY_V2_1_1,
            A.MODULE_PROXY_FACTORY,
            A.SAFE_L2_SINGLETON,
            A.SAFE_PROXY_FACTORY,
            A.SAFE_FALLBACK_HANDLER,
            A.UNIVERSAL_ROUTER_2_1_2,
            A.PERMIT2,
            A.V3_FACTORY,
            A.POOL_WETH_USDC_500,
            A.WETH,
            A.USDC
        ];
        for (uint256 i; i < addrs.length; ++i) {
            assertGt(addrs[i].code.length, 0, "no code");
        }
    }

    function test_codehashesMatchRecorded() public view {
        assertEq(A.ROLES_MASTERCOPY_V2_1_1.codehash, ROLES_MASTERCOPY_CODEHASH, "roles mastercopy");
        assertEq(A.UNIVERSAL_ROUTER_2_1_2.codehash, UNIVERSAL_ROUTER_CODEHASH, "universal router");
        assertEq(A.MODULE_PROXY_FACTORY.codehash, MODULE_PROXY_FACTORY_CODEHASH, "module proxy factory");
        assertEq(A.SAFE_L2_SINGLETON.codehash, SAFE_L2_SINGLETON_CODEHASH, "safe singleton");
        assertEq(A.SAFE_PROXY_FACTORY.codehash, SAFE_PROXY_FACTORY_CODEHASH, "safe proxy factory");
        assertEq(A.PERMIT2.codehash, PERMIT2_CODEHASH, "permit2");
    }

    /// #6.1: the alternate router and the unapproved token of the #6 controls exist at the pinned
    /// block. Codehashes read on 4 Dec 2026 at block 65,890,000. cbBTC is a proxy; its hash pins
    /// the proxy code only.
    function test_sixControlAddresses() public view {
        assertEq(
            A.SWAP_ROUTER_02.codehash,
            0x38bd640f47df62b2fd5a6755a63f4976ad847dc9b946ae0d145d21d16bb124e4,
            "SwapRouter02"
        );
        assertEq(A.CBBTC.codehash, 0x91149353e08445ba77a52bf7e4cef919054027f4ad42812b4314bbaf2abd8b71, "cbBTC");
        (bool ok, bytes memory ret) = A.SWAP_ROUTER_02.staticcall(abi.encodeWithSignature("factory()"));
        assertTrue(ok);
        assertEq(abi.decode(ret, (address)), A.V3_FACTORY, "SwapRouter02 uses the same v3 factory");
        assertTrue(A.SWAP_ROUTER_02 != A.UNIVERSAL_ROUTER_2_1_2);
    }

    function test_poolIsWethUsdc500FromFactory() public view {
        IV3Pool pool = IV3Pool(A.POOL_WETH_USDC_500);
        assertEq(pool.token0(), A.WETH, "token0");
        assertEq(pool.token1(), A.USDC, "token1");
        assertEq(pool.fee(), 500, "fee");
        assertEq(IV3Factory(A.V3_FACTORY).getPool(A.WETH, A.USDC, 500), A.POOL_WETH_USDC_500, "factory");
    }
}
