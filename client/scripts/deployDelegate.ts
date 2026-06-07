import { createWalletClient, http, parseEther, encodeFunctionData, Hex, PrivateKeyAccount } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import * as fs from "fs";
import * as dotenv from "dotenv";

dotenv.config();

const RPC_URL = process.env.SEPOLIA_RPC || "https://eth-sepolia.g.alchemy.com/v2/demo";
const DEPLOYER_KEY = process.env.DEPLOYER_KEY!;
const WALLET_KEYS = (
  process.env.WALLET_KEYS || ""
).split(",").filter(Boolean);

const DELEGATE_ABI = [
  { "inputs": [], "stateMutability": "nonpayable", "type": "constructor" },
  { "inputs": [{ "internalType": "address", "name": "sessionKey", "type": "address" }, { "internalType": "uint256", "name": "durationSeconds", "type": "uint256" }], "name": "addSessionKey", "outputs": [], "stateMutability": "nonpayable", "type": "function" },
  { "inputs": [{ "internalType": "address", "name": "sessionKey", "name": "nonce", "type": "uint256" }, { "internalType": "tuple[]", "name": "calls", "type": "tuple[]" }, { "internalType": "bytes", "name": "signature", "type": "bytes" }], "name": "executeWithSessionKey", "outputs": [], "stateMutability": "nonpayable", "type": "function" },
  { "inputs": [{ "components": [{ "internalType": "address", "name": "target", "type": "address" }, { "internalType": "uint256", "name": "value", "type": "uint256" }, { "internalType": "bytes", "name": "callData", "type": "bytes" }], "internalType": "struct UniversalDelegate.Call[]", "name": "calls", "type": "tuple[]" }], "name": "executeBatch", "outputs": [{ "internalType": "bytes[]", "name": "results", "type": "bytes[]" }], "stateMutability": "payable", "type": "function" },
  { "inputs": [{ "internalType": "address", "name": "sessionKey", "type": "address" }], "name": "getSessionKeyInfo", "outputs": [{ "internalType": "bool", "name": "active", "type": "bool" }, { "internalType": "uint256", "name": "expiry", "type": "uint256" }], "stateMutability": "view", "type": "function" }
] as const;

interface Call {
  target: Hex;
  value: bigint;
  callData: Hex;
}

async function main() {
  if (!DEPLOYER_KEY) throw new Error("DEPLOYER_KEY required in .env");
  if (WALLET_KEYS.length === 0) throw new Error("WALLET_KEYS required in .env (comma-separated)");

  const deployer = privateKeyToAccount(DEPLOYER_KEY as Hex);
  const client = createWalletClient({ account: deployer, chain: sepolia, transport: http(RPC_URL) });

  // 1. Deploy UniversalDelegate (run once, save address)
  console.log("Deploying UniversalDelegate...");
  const bytecode = fs.readFileSync("../out/UniversalDelegate.sol/UniversalDelegate.json", "utf8");
  const { bytecode: deployedBytecode } = JSON.parse(bytecode);
  
  const deployHash = await client.deployContract({
    abi: DELEGATE_ABI,
    bytecode: deployedBytecode as Hex,
    args: [],
  });
  
  const receipt = await client.waitForTransactionReceipt({ hash: deployHash });
  const delegateAddress = receipt.contractAddress!;
  console.log("Delegate deployed at:", delegateAddress);
  
  fs.writeFileSync("delegate-address.txt", delegateAddress);
  
  // 2. Each wallet authorizes the delegate via EIP-7702 (tx type 0x04)
  console.log("\nAuthorizing delegate for each wallet...");
  for (const [i, key] of WALLET_KEYS.entries()) {
    const wallet = privateKeyToAccount(key as Hex);
    const walletClient = createWalletClient({ account: wallet, chain: sepolia, transport: http(RPC_URL) });
    
    // EIP-7702 authorization: sign message authorizing delegate code
    const auth = await walletClient.signAuthorization({
      contractAddress: delegateAddress,
      executor: "self",
    });
    
    // Send type 0x04 transaction
    const authHash = await walletClient.sendTransaction({
      authorizationList: [auth],
      to: wallet.address, // self-call to set code
      data: "0x",
    });
    
    await walletClient.waitForTransactionReceipt({ hash: authHash });
    console.log(`Wallet ${i+1} (${wallet.address.slice(0,8)}...) authorized`);
  }
  
  // 3. Add session key (one key controls all 10 wallets)
  const sessionKey = privateKeyToAccount(process.env.SESSION_KEY! as Hex);
  const sessionClient = createWalletClient({ account: sessionKey, chain: sepolia, transport: http(RPC_URL) });
  
  const duration = 86400 * 30; // 30 days
  const addKeyHash = await sessionClient.writeContract({
    address: delegateAddress,
    abi: DELEGATE_ABI,
    functionName: "addSessionKey",
    args: [sessionKey.address, BigInt(duration)],
  });
  await client.waitForTransactionReceipt({ hash: addKeyHash });
  console.log(`\nSession key ${sessionKey.address} added (30 days)`);
  console.log("\nDONE. Save delegate-address.txt and use session key for batch operations.");
}

main().catch(console.error);