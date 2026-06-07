import { createWalletClient, createPublicClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import * as dotenv from "dotenv";

dotenv.config();

const RPC_URL = "https://ethereum-sepolia-rpc.publicnode.com";
const DELEGATE_ADDRESS = "0x44fde9677df9bed2cc139db800be691f8020a1fc";

const WALLET_KEYS = [
  "0x034533dc6febbf2ee58fb6e5895b031924892ee6238c767a5401e4f99ad534c2",
  "0x3c39e093441c52605575af3ba4cd2371b18b52cbb010258eceb4481708afbc48",
  "0xad1b6c6b1a8bc997160b8a48bc9c92136e533ed3be9260ed489aab2c08d6e2bf",
  "0xc74430868c6b144ea38031a905764113ef6e13d0e607219cc66edda08cda7802",
  "0xbd35917e056384c5d2d88e11edb6e0e6f906c8de6e4b51cab30845d14000ab75",
  "0xa5025c692b311da5b23e18dd29ed8e7ffb450377c746806f21830d607438e265",
  "0xef41ef7cec9345f5cfe69723d90bb59c60cddc2b5cd945ac12b310e332c665d7",
  "0x579b84d635dfc3524ae7b9810fa28ec4f9c62988053ff2e92e82836882d3b310",
  "0x71add5962c2881595b3e184ce6374c3b1004affce91248a53cc2fc62c9230571",
  "0xd792fdb518078e72cba25b6de3f7418ec1d08412acaba3e94ffac9c898046d1c",
];

const publicClient = createPublicClient({
  chain: sepolia,
  transport: http(RPC_URL),
});

async function authorizeWallet(privateKey: string, index: number) {
  const wallet = privateKeyToAccount(privateKey as `0x${string}`);
  const walletClient = createWalletClient({
    account: wallet,
    chain: sepolia,
    transport: http(RPC_URL),
  });

  console.log(`\n[${index + 1}/10] Authorizing ${wallet.address}...`);

  try {
    const auth = await walletClient.signAuthorization({
      contractAddress: DELEGATE_ADDRESS as `0x${string}`,
      executor: "self",
    });

    const hash = await walletClient.sendTransaction({
      authorizationList: [auth],
      to: wallet.address,
      data: "0x",
    });

    console.log(`  Tx: ${hash}`);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(`  ✅ Confirmed in block ${receipt.blockNumber}`);
    return hash;
  } catch (error) {
    console.error(`  ❌ Failed:`, error);
    return null;
  }
}

async function main() {
  console.log(`Authorizing 10 wallets to delegate: ${DELEGATE_ADDRESS}`);
  console.log(`RPC: ${RPC_URL}`);

  for (let i = 0; i < WALLET_KEYS.length; i++) {
    await authorizeWallet(WALLET_KEYS[i], i);
    await new Promise(resolve => setTimeout(resolve, 2000));
  }

  console.log("\n✅ All authorizations complete!");
  console.log("Delegates can now execute via session key.");
}

main().catch(console.error);