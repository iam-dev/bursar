// ABI fragments for the pinned versions (Roles v2.1.1 at gnosisguild/zodiac-modifier-roles@6ccfb2c,
// zodiac-core, Safe 1.4.1, Permit2, ERC-20). Event names carry the `indexed` flags of the source;
// test/unit/abi.test.ts checks that each event's selector equals its topic in literals.json.
import { parseAbi } from "viem";

export const rolesEventsAbi = parseAbi([
  "event AllowTarget(bytes32 roleKey, address targetAddress, uint8 options)",
  "event RevokeTarget(bytes32 roleKey, address targetAddress)",
  "event ScopeTarget(bytes32 roleKey, address targetAddress)",
  "event AllowFunction(bytes32 roleKey, address targetAddress, bytes4 selector, uint8 options)",
  "event RevokeFunction(bytes32 roleKey, address targetAddress, bytes4 selector)",
  "event ScopeFunction(bytes32 roleKey, address targetAddress, bytes4 selector, (uint8 parent, uint8 paramType, uint8 operator, bytes compValue)[] conditions, uint8 options)",
  "event SetAllowance(bytes32 allowanceKey, uint128 balance, uint128 maxRefill, uint128 refill, uint64 period, uint64 timestamp)",
  "event ConsumeAllowance(bytes32 allowanceKey, uint128 consumed, uint128 newBalance)",
  "event AssignRoles(address module, bytes32[] roleKeys, bool[] memberOf)",
  "event SetDefaultRole(address module, bytes32 defaultRoleKey)",
  "event SetUnwrapAdapter(address to, bytes4 selector, address adapter)",
  "event EnabledModule(address module)",
  "event DisabledModule(address module)",
  "event OwnershipTransferred(address indexed previousOwner, address indexed newOwner)",
  "event AvatarSet(address indexed previousAvatar, address indexed newAvatar)",
  "event TargetSet(address indexed previousTarget, address indexed newTarget)",
  "event RolesModSetup(address indexed initiator, address indexed owner, address indexed avatar, address target)",
  "event Initialized(uint64 version)",
  "event HashExecuted(bytes32 hash)",
  "event HashInvalidated(bytes32 hash)",
]);

export const rolesReadAbi = parseAbi([
  "function owner() view returns (address)",
  "function avatar() view returns (address)",
  "function target() view returns (address)",
  "function allowances(bytes32 key) view returns (uint128 refill, uint128 maxRefill, uint64 period, uint128 balance, uint64 timestamp)",
  "function defaultRoles(address module) view returns (bytes32)",
  "function unwrappers(bytes32 key) view returns (address)",
  "function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)",
]);

export const safeReadAbi = parseAbi([
  "function VERSION() view returns (string)",
  "function getOwners() view returns (address[])",
  "function getThreshold() view returns (uint256)",
  "function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)",
]);

export const tokenReadAbi = parseAbi([
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
]);

export const permit2ReadAbi = parseAbi([
  "function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)",
]);

export const poolReadAbi = parseAbi([
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function fee() view returns (uint24)",
  "function getPool(address tokenA, address tokenB, uint24 fee) view returns (address)",
]);

export const SENTINEL = "0x0000000000000000000000000000000000000001" as const;
