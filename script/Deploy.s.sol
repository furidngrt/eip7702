// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/UniversalDelegate.sol";

contract DeployUniversalDelegate is Script {
    function run() external {
        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));
        
        UniversalDelegate delegate = new UniversalDelegate();
        
        console.log("UniversalDelegate deployed at:", address(delegate));
        console.log("Deployer:", msg.sender);
        
        vm.stopBroadcast();
    }
}