import { createWalletClient, http, encodeFunctionData, Hex, PrivateKeyAccount } from "viem";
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
const SESSION_KEY = process.env.SESSION_KEY!;

const DELEGATE_ADDRESS = fs.readFileSync("delegate-address.txt", "utf8").trim() as Hex;

const DELEGATE_ABI = [
  { "inputs": [{ "internalType": "address", "name": "sessionKey", "type": "address" }, { "internalType": "uint256", "name": "nonce", "type": "uint256" }, { "components": [{ "internalType": "address", "name": "target", "type": "address" }, { "internalType": "uint256", "name": "value", "type": "uint256" }, { "internalType": "bytes", "name": "callData", "type": "bytes" }], "internalType": "struct UniversalDelegate.Call[]", "name": "calls", "type": "tuple[]" }, { "internalType": "bytes", "name": "signature", "type": "bytes" }], "name": "executeWithSessionKey", "outputs": [], "stateMutability": "nonpayable", "type": "function" }
] as const;

interface Call { target: Hex; value: bigint; callData: Hex; }

async function signSessionCall(
  sessionKey: PrivateKeyAccount,
  delegateAddress: Hex,
  calls: Call[],
  nonce: bigint
): Promise<Hex> {
  // Hash the calls
  const callsEncoded = calls.map(c => 
    encodeFunctionData({ 
      abi: [{ name: "Call", type: "tuple", components: [
        { name: "target", type: "address" },
        { name: "value", type: "uint256" },
        { name: "callData", type: "bytes" }
      ] }],
      functionName: "Call",
      args: [c.target, c.value, c.callData]
    })
  );
  
  // For simplicity, hash the array of calls
  // In production, use proper EIP-712 domain separator
  const callHash = await sessionKey.signMessage({
    raw: true,
    message: { raw: Buffer.concat(callsEncoded.map(c => Buffer.from(c.slice(2), "hex"))) }
  });
  
  // Build signature: sessionKey(20) + expiry(32) + nonce(32) + v(1) + r(32) + s(32) = 117 bytes
  const expiry = BigInt(Math.floor(Date.now() / 1000) + 86400); // 24h from now
  const sig = await sessionKey.signMessage({
    raw: true,
    message: { raw: Buffer.from("dummy") } // placeholder
  });
  
  // This is simplified - proper implementation needs EIP-1271 compatible signing
  // For now, return placeholder
  return "0x" + sessionKey.address.slice(2).padStart(40, "0") + 
    expiry.toString(16).padStart(64, "0") + 
    nonce.toString(16).padStart(64, "0") +
    "1b" + "0".repeat(64) + "0".repeat(64); // v=27, r,s=0 (placeholder)
}

async function main() {
  if (!SESSION_KEY) throw new Error("SESSION_KEY required in .env");

  const delegateAddress = DELEGATE_ADDRESS;
  const sessionKey = privateKeyToAccount(SESSION_KEY as Hex);
  const nonce = BigInt(Math.floor(Date.now() / 1000)); // use timestamp as nonce

  // Example: batch claim from 3 different contracts for ALL 10 wallets
  // Each wallet calls claim() on their respective contract
  const calls: Call[] = [];
  
  // Example ERC20 claim calls - replace with actual contract addresses
  const claimABI = [{ "inputs": [], "name": "claim", "outputs": [], "stateMutability": "nonpayable", "type": "function" }] as const;
  
  for (const walletKey of WALLET_KEYS) {
    const wallet = privateKeyToAccount(walletKey as Hex);
    // Example: each wallet claims from a contract
    // calls.push({
    //   target: "0xContractAddress" as Hex,
    //   value: 0n,
    //   callData: encodeFunctionData({ abi: claimABI, functionName: "claim" })
    // });
  }

  console.log(`Executing ${calls.length} calls via session key ${sessionKey.address}`);
  console.log("Delegate:", delegateAddress);
  console.log("Nonce:", nonce.toString());
  
  if (calls.length === 0) {
    console.log("No calls configured - edit script to add actual contract calls");
    return;
  }

  const client = createWalletClient({ account: sessionKey, chain: sepolia, transport: http(RPC_URL) });
  
  const signature = await signSessionCall(sessionKey, delegateAddress, calls, nonce);
  console.log("Signature:", signature.slice(0, 20) + "...");
  
  const hash = await client.writeContract({
    address: delegateAddress,
    abi: DELEGATE_ABI,
    functionName: "executeWithSessionKey",
    args: [sessionKey.address, nonce, calls, signature],
  });
  
  console.log("Tx sent:", hash);
  const receipt = await client.waitForTransactionReceipt({ hash });
  console.log("Tx confirmed:", receipt.transactionHash);
  console.log("Gas used:", receipt.gasUsed.toString());
}

main().catch(console.error);