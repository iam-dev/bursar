// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Minimal interface to the deployed Zodiac Roles v2.1.1 module, written for Bursar.
/// Enum orders and signatures follow the Roles v2.1.1 source (packages/evm/contracts, Types.sol,
/// PermissionBuilder.sol, Roles.sol, PermissionChecker.sol), read on 4 Dec 2026.

enum ParameterType {
    None,
    Static,
    Dynamic,
    Tuple,
    Array,
    Calldata,
    AbiEncoded
}

enum Operator {
    Pass, // 0
    And, // 1
    Or, // 2
    Nor, // 3
    _Placeholder04,
    Matches, // 5
    ArraySome, // 6
    ArrayEvery, // 7
    ArraySubset, // 8
    _Placeholder09,
    _Placeholder10,
    _Placeholder11,
    _Placeholder12,
    _Placeholder13,
    _Placeholder14,
    EqualToAvatar, // 15
    EqualTo, // 16
    GreaterThan, // 17
    LessThan, // 18
    SignedIntGreaterThan, // 19
    SignedIntLessThan, // 20
    Bitmask, // 21
    Custom, // 22
    _Placeholder23,
    _Placeholder24,
    _Placeholder25,
    _Placeholder26,
    _Placeholder27,
    WithinAllowance, // 28
    EtherWithinAllowance, // 29
    CallWithinAllowance, // 30
    _Placeholder31
}

enum ExecutionOptions {
    None,
    Send,
    DelegateCall,
    Both
}

/// Roles v2.1.1 PermissionChecker.Status
enum Status {
    Ok,
    DelegateCallNotAllowed,
    TargetAddressNotAllowed,
    FunctionNotAllowed,
    SendNotAllowed,
    OrViolation,
    NorViolation,
    ParameterNotAllowed,
    ParameterLessThanAllowed,
    ParameterGreaterThanAllowed,
    ParameterNotAMatch,
    NotEveryArrayElementPasses,
    NoArrayElementPasses,
    ParameterNotSubsetOfAllowed,
    BitmaskOverflow,
    BitmaskNotAllowed,
    CustomConditionViolation,
    AllowanceExceeded,
    CallAllowanceExceeded,
    EtherAllowanceExceeded
}

struct ConditionFlat {
    uint8 parent;
    ParameterType paramType;
    Operator operator;
    bytes compValue;
}

interface IRoles {
    error NoMembership();
    error ConditionViolation(Status status, bytes32 info);
    error ModuleTransactionFailed();

    function owner() external view returns (address);
    function avatar() external view returns (address);
    function target() external view returns (address);
    function isModuleEnabled(address module) external view returns (bool);

    function assignRoles(address module, bytes32[] calldata roleKeys, bool[] calldata memberOf) external;
    function scopeTarget(bytes32 roleKey, address targetAddress) external;
    function scopeFunction(
        bytes32 roleKey,
        address targetAddress,
        bytes4 selector,
        ConditionFlat[] memory conditions,
        ExecutionOptions options
    ) external;
    function setAllowance(
        bytes32 key,
        uint128 balance,
        uint128 maxRefill,
        uint128 refill,
        uint64 period,
        uint64 timestamp
    ) external;
    function allowances(bytes32 key)
        external
        view
        returns (uint128 refill, uint128 maxRefill, uint64 period, uint128 balance, uint64 timestamp);

    /// operation: 0 = Call, 1 = DelegateCall
    function execTransactionWithRole(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        bytes32 roleKey,
        bool shouldRevert
    ) external returns (bool success);

    /// Same authorization; also returns the inner call's return or revert data. With
    /// shouldRevert = false an inner failure returns (false, data) instead of reverting.
    function execTransactionWithRoleReturnData(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        bytes32 roleKey,
        bool shouldRevert
    ) external returns (bool success, bytes memory returnData);
}

interface IModuleProxyFactory {
    function deployModule(address masterCopy, bytes memory initializer, uint256 saltNonce)
        external
        returns (address proxy);
}
