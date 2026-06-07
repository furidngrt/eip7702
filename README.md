# UniversalDelegate

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Solidity](https://img.shields.io/badge/Solidity-%5E0.8.24-blue)](https://soliditylang.org)
[![Foundry](https://img.shields.io/badge/Foundry-v1.0.0-orange)](https://getfoundry.sh)

Singleton delegate contract for EOAs via [EIP-7702](https://eips.ethereum.org/EIPS/eip-7702).

**Deploy once.** Any EOA authorizes this address as its delegate via a type-0x04 transaction, unlocking batch execution, session keys, and gas sponsorship — without deploying a new contract per EOA.

---

## Deployed Address

| Network | Address |
|---------|---------|
| Sepolia | [`0x44fde9677df9bed2cc139db800be691f8020a1fc`](https://sepolia.etherscan.io/address/0x44fde9677df9bed2cc139db800be691f8020a1fc) |

---

## Quick Start

```bash
git clone git@github.com:furidngrt/eip7702.git
cd eip7702

# Install Foundry dependencies
forge install

# Build
forge build

# Run tests
forge test

# Deploy to Sepolia (set PRIVATE_KEY and RPC in .env first)
cp .env.example .env
source .env
forge script script/Deploy.s.sol --rpc-url $SEPOLIA_RPC --broadcast
```

---

## Architecture

```
EOA (user wallet)
  │
  ├─ EIP-7702 authorization (tx type 0x04)
  │  └─ sets delegate = 0x44fd...a1fc
  │
  └─ Any call to EOA is now routed through:
       └── UniversalDelegate (singleton, deployed once)
            ├── executeBatch(calls)          — atomic multi-call
            ├── executeWithSessionKey(...)   — EIP-712 signed session key execution
            └── executeSponsored(...)        — gasless relay with sponsor signature
```

---

## Contract Interface

### Core Execution

```solidity
/// Batch-execute arbitrary calls. Reverts entirely if any call fails.
function executeBatch(Call[] calldata calls)
    external payable returns (bytes[] memory results);
```

### Session Keys

```solidity
/// Add a time-limited session key.
function addSessionKey(address sessionKey, uint256 durationSeconds) external;

/// Revoke a session key (owner-only).
function revokeSessionKey(address sessionKey) external;

/// Extend expiry of an existing key.
function extendSessionKey(address sessionKey, uint256 additionalSeconds) external;

/// Execute via EIP-712 signature from a session key.
function executeWithSessionKey(
    address sessionKey,
    uint256 nonce,
    Call[] calldata calls,
    bytes calldata signature
) external;

/// Get session key status.
function getSessionKeyInfo(address sessionKey) external view returns (bool active, uint256 expiry);
```

### Gas Sponsorship

```solidity
/// Relayer executes calls; sponsor signs off-chain via EIP-712.
function executeSponsored(
    address sponsor,
    uint256 nonce,
    Call[] calldata calls,
    bytes calldata sponsorSignature
) external;
```

### Administration

```solidity
function pause() external;
function unpause() external;
function transferOwnership(address newOwner) external;
function setMaxSessionDuration(uint256 newDuration) external;
function recoverFunds(address payable to, uint256 amount) external;
```

### View Functions

```solidity
function owner() external view returns (address);
function paused() external view returns (bool);
function maxSessionDuration() external view returns (uint256);
function batchCounter() external view returns (uint256);
function domainSeparator() external view returns (bytes32);
function isAuthorizedEOA(address eoa) external view returns (bool);
```

### EIP-1271

```solidity
function isValidSignature(bytes32 hash, bytes calldata signature)
    external view returns (bytes4 magicValue);
```

---

## EIP-712 Domain

Session key and sponsor signatures use EIP-712 typed data:

```
name:    "UniversalDelegate"
version: "2"
chainId: (dynamic)
verifyingContract: address(this)
```

**SessionKeyPayload**
```
SessionKeyPayload(address sessionKey,uint256 nonce,bytes32 callsHash)
```

**SponsorPayload**
```
SponsorPayload(address sponsor,uint256 nonce,bytes32 callsHash)
```

---

## Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| **ERC-7201 storage** | Proxy-safe namespaced layout — no storage collisions |
| **EIP-712 signatures** | Structured, human-readable off-chain signing |
| **Packed 117-byte EIP-1271** | Gas-efficient on-chain validation for relays |
| **Max session duration** | Default 365 days, prevents unbounded delegations |
| **Owner-only revoke** | Session key holders cannot self-revoke (security) |
| **Fallback marks authorization** | Tracks which EOAs have authorized the delegate |

---

## Development

```bash
# Compile
forge build

# Run tests
forge test -vvv

# Gas report
forge test --gas-report

# Deploy
forge script script/Deploy.s.sol --rpc-url $RPC --broadcast --verify

# Verify on Etherscan
forge verify-contract <address> src/UniversalDelegate.sol:UniversalDelegate \
  --chain sepolia \
  --etherscan-api-key $ETHERSCAN_KEY
```

---

## License

MIT © 2025