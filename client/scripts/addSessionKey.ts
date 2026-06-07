import { createWalletClient, createPublicClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const RPC_URL = "https://ethereum-sepolia-rpc.publicnode.com";
const DELEGATE_ADDRESS = "0x44fde9677df9bed2cc139db800be691f8020a1fc";
const DEPLOYER_KEY = "0xdbad1d126fb5849e86ef2d47aff8ad5d499217b2cf9370880fc0fd84acad8bcd";
const SESSION_KEY = "0x0207220b144a6466bb605993481fe598842b563f795b4588893ca346b3dfefda";

const DELEGATE_ABI = [
  { "inputs": [{ "internalType": "address", "name": "sessionKey", "type": "address" }, { "internalType": "uint256", "name": "durationSeconds", "type": "uint256" }], "name": "addSessionKey", "outputs": [], "stateMutability": "nonpayable", "type": "function" }
] as const;

const publicClient = createPublicClient({ chain: sepolia, transport: http(RPC_URL) });

async function main() {
  const deployer = privateKeyToAccount(DEPLOYER_KEY as `0x${string}`);
  const sessionAccount = privateKeyToAccount(SESSION_KEY as `0x${string}`);
  const client = createWalletClient({ account: deployer, chain: sepolia, transport: http(RPC_URL) });

  console.log(`Deployer: ${deployer.address}`);
  console.log(`Adding session key: ${sessionAccount.address}`);
  console.log(`Delegate: ${DELEGATE_ADDRESS}`);
  console.log(`Duration: 30 days`);

  const hash = await client.writeContract({
    address: DELEGATE_ADDRESS as `0x${string}`,
    abi: DELEGATE_ABI,
    functionName: "addSessionKey",
    args: [sessionAccount.address, BigInt(86400 * 30)],
  });

  console.log(`Tx: ${hash}`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log(`✅ Confirmed in block ${receipt.blockNumber}`);
  console.log(`Session key active for 30 days!`);
}

main().catch(console.error);