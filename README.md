# EIP-7702 UniversalDelegate

Singleton delegate contract for EOA accounts via [EIP-7702](https://eips.ethereum.org/EIPS/eip-7702).

Deploy once. EOAs authorize this contract via type-0x04 transactions and gain:
- **Batch execution** — atomic multi-call with full revert
- **Session keys** — time-limited delegation with EIP-712 signatures
- **Gas sponsorship** — relayers pay gas, sponsors sign off-chain

## Deploy

```bash
forge install
cp .env.example .env
# Edit .env with your PRIVATE_KEY and SEPOLIA_RPC
forge script script/Deploy.s.sol --rpc-url $SEPOLIA_RPC --broadcast
```

## Contract (Sepolia)

`0x44fde9677df9bed2cc139db800be691f8020a1fc`

## Usage

```solidity
// EOA signs EIP-7702 authorization (type 0x04) setting delegate = contract address
// Then batch-execute:
delegate.executeBatch(calls);

// Or add a session key:
delegate.addSessionKey(sessionKey, 30 days);

// Session key executes with EIP-712 signature:
delegate.executeWithSessionKey(sessionKey, nonce, calls, signature);
```

## Features

| Feature | Description |
|---|---|
| Batch execution | Atomic multi-call with revert-bubbling |
| Session keys | EIP-712 typed signatures, max duration cap |
| Gas sponsorship | EIP-712 sponsor signature validation |
| Pause/unpause | Emergency circuit breaker |
| Fund recovery | Owner can recover stuck ETH |
| ERC-7201 storage | Namespaced layout (proxy-safe) |
| Ownership transfer | Rotate deployer key |

## License

MIT