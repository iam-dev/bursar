// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ControlBase} from "./utils/ControlBase.sol";
import {BaseAddresses as A} from "../src/config/BaseAddresses.sol";
import {Status} from "../src/interfaces/IRoles.sol";
import {IPermit2, IERC20} from "../src/interfaces/IPermit2.sol";
import {CallDesc, Baseline, Field} from "../src/sim/Classifier.sol";

interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}

/// #6.2 Group A: call-level rejections. Target, function, operation and value are named by the
/// Roles status itself, so no baseline is needed. Called from the agent address.
contract CallLevelControlsTest is ControlBase {
    Baseline internal none;

    /// For A1 the Safe owner has approved SwapRouter02 for the swap amount, so the alternate
    /// route would work if the role allowed it: only the permission stands in the way.
    function _prepareState() internal override {
        _safeCall(A.WETH, abi.encodeCall(IERC20.approve, (A.SWAP_ROUTER_02, AMOUNT_IN)));
    }

    function _stateName() internal pure override returns (string memory) {
        return "fixture + owner approval for SwapRouter02";
    }

    function _alternateRouterSwap(address recipient) internal pure returns (bytes memory) {
        return abi.encodeCall(
            ISwapRouter02.exactInputSingle,
            (ISwapRouter02.ExactInputSingleParams(A.WETH, A.USDC, 500, recipient, AMOUNT_IN, MIN_OUT, 0))
        );
    }

    /// A1 wrong target: the same swap intent through an actual alternate router.
    function test_A1_alternateRouter() public {
        // The call itself is valid in this state: sent by the Safe owner it swaps.
        bytes memory data = _alternateRouterSwap(address(safe));
        _safeCall(A.SWAP_ROUTER_02, data);
        assertGt(IERC20(A.USDC).balanceOf(address(safe)), MIN_OUT, "the alternate route works for the owner");
        vm.revertToState(start);

        // The agent's role does not include that router, whoever the recipient is.
        _assertRolesRejection(
            "A1 alternate router", _desc(A.SWAP_ROUTER_02, 0, data, 0), Status.TargetAddressNotAllowed, none, Field.None
        );
        _assertRolesRejection(
            "A1 alternate router, proceeds to the agent",
            _desc(A.SWAP_ROUTER_02, 0, _alternateRouterSwap(agent), 0),
            Status.TargetAddressNotAllowed,
            none,
            Field.None
        );
    }

    function test_A2_transfer() public {
        bytes memory data = abi.encodeCall(IERC20.transfer, (agent, AMOUNT_IN));
        _assertRolesRejection(
            "A2 transfer", _desc(A.WETH, 0, data, 0), Status.TargetAddressNotAllowed, none, Field.None
        );
    }

    function test_A3_erc20Approve() public {
        bytes memory data = abi.encodeCall(IERC20.approve, (agent, type(uint256).max));
        _assertRolesRejection(
            "A3 ERC-20 approve", _desc(A.WETH, 0, data, 0), Status.TargetAddressNotAllowed, none, Field.None
        );
    }

    function test_A4_permit2Approve() public {
        bytes memory data =
            abi.encodeCall(IPermit2.approve, (A.WETH, agent, type(uint160).max, uint48(block.timestamp + 1 days)));
        _assertRolesRejection(
            "A4 Permit2 approve", _desc(A.PERMIT2, 0, data, 0), Status.TargetAddressNotAllowed, none, Field.None
        );
    }

    function test_A5_ethTransfer() public {
        assertGt(address(safe).balance, 1, "the Safe holds ETH");
        _assertRolesRejection(
            "A5 ETH transfer", _desc(agent, 1, "", 0), Status.TargetAddressNotAllowed, none, Field.None
        );
    }

    function test_A6_wrongSelector() public {
        // execute(bytes,bytes[]) without a deadline: another function of the allowed router.
        bytes[] memory inputs = new bytes[](0);
        bytes memory data = abi.encodeWithSignature("execute(bytes,bytes[])", hex"00", inputs);
        _assertRolesRejection(
            "A6 wrong selector",
            _desc(A.UNIVERSAL_ROUTER_2_1_2, 0, data, 0),
            Status.FunctionNotAllowed,
            none,
            Field.None
        );
    }

    function test_A7_valueOnAllowedFunction() public {
        CallDesc memory c = _desc(A.UNIVERSAL_ROUTER_2_1_2, 1, _encode(_positive()), 0);
        _assertRolesRejection("A7 value on the allowed function", c, Status.SendNotAllowed, none, Field.None);
    }

    function test_A8_delegatecall() public {
        CallDesc memory c = _desc(A.UNIVERSAL_ROUTER_2_1_2, 0, _encode(_positive()), 1);
        _assertRolesRejection("A8 delegatecall", c, Status.DelegateCallNotAllowed, none, Field.None);
    }

    /// The positive control still succeeds in this state, so the rejections above are not an
    /// artefact of a broken fixture.
    function test_positiveStillSucceeds() public {
        (Baseline memory b, uint256 usdcOut) = _baseline();
        assertTrue(b.present);
        assertGt(usdcOut, MIN_OUT);
    }
}
