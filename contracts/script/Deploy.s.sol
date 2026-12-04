// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KalibraPool} from "../src/KalibraPool.sol";

/// @notice forge script script/Deploy.s.sol --rpc-url fuji --broadcast --verify
/// Env: PRIVATE_KEY, USDC_ADDRESS, OPERATOR_ADDRESS (optional, defaults to deployer),
///      TREASURY_ADDRESS (optional, defaults to deployer), FEE_BPS (optional, default 250).
contract Deploy is Script {
    function run() external returns (KalibraPool pool) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address usdc = vm.envAddress("USDC_ADDRESS");
        address operator = vm.envOr("OPERATOR_ADDRESS", deployer);
        address treasury = vm.envOr("TREASURY_ADDRESS", deployer);
        uint16 feeBps = uint16(vm.envOr("FEE_BPS", uint256(250)));

        vm.startBroadcast(pk);
        pool = new KalibraPool(IERC20(usdc), deployer, operator, treasury, feeBps);
        vm.stopBroadcast();

        console.log("KalibraPool", address(pool));
    }
}
