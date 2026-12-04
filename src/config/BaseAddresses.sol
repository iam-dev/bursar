// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Contract addresses on Base (chain 8453) used by Bursar. One place per chain, so a
/// different network would be a config change (see docs/decisions.md, 4 December 2026).
library BaseAddresses {
    uint256 internal constant CHAIN_ID = 8453;

    /// @dev Fork block pinned for reproducible tests (Fri 4 Dec 2026).
    uint256 internal constant FORK_BLOCK = 65_890_000;

    // Zodiac
    address internal constant ROLES_MASTERCOPY_V2_1_1 = 0xF2964CE6161ce0e75964Fe7927cE114cb0B283D5;
    address internal constant MODULE_PROXY_FACTORY = 0x000000000000aDdB49795b0f9bA5BC298cDda236;

    // Safe 1.4.1
    address internal constant SAFE_L2_SINGLETON = 0x29fcB43b46531BcA003ddC8FCB67FFE91900C762;
    address internal constant SAFE_PROXY_FACTORY = 0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67;
    address internal constant SAFE_FALLBACK_HANDLER = 0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99;

    // Uniswap
    address internal constant UNIVERSAL_ROUTER_2_1_2 = 0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40;
    address internal constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    address internal constant V3_FACTORY = 0x33128a8fC17869897dcE68Ed026d694621f6FDfD;
    address internal constant POOL_WETH_USDC_500 = 0xd0b53D9277642d899DF5C87A3966A349A798F224;
    /// @dev Not part of any role. The alternate router of the wrong-target control (#6, A1).
    address internal constant SWAP_ROUTER_02 = 0x2626664c2603336E57B271c5C0b26F421741e481;

    // Tokens
    address internal constant WETH = 0x4200000000000000000000000000000000000006;
    address internal constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    /// @dev Not part of any role. The unapproved token of the #6 controls (B7, C6).
    address internal constant CBBTC = 0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf;
}
