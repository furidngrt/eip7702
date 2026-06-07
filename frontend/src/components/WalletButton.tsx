import { useWallet } from '../hooks/useWallet'

export function WalletButton() {
  const { address, isConnected, connect, disconnect, switchChain, isWrongChain, chainId, error } = useWallet()

  if (!isConnected) {
    return (
      <button className="wallet-btn primary" onClick={connect} disabled={error !== null}>
        {error ? 'Error - Retry' : 'Connect Wallet'}
      </button>
    )
  }

  return (
    <div className="wallet-connected">
      <div className="wallet-info">
        <span className="account-address">
          {address?.slice(0, 6)}...{address?.slice(-4)}
        </span>
        <span className={`chain-badge ${isWrongChain ? 'wrong' : ''}`}>
          Chain: {chainId === 11155111 ? 'Sepolia' : `Unknown (${chainId})`}
          {isWrongChain && ' ⚠️'}
        </span>
      </div>
      <div className="wallet-actions">
        {isWrongChain && (
          <button className="wallet-btn secondary" onClick={() => switchChain()}>
            Switch to Sepolia
          </button>
        )}
        <button className="wallet-btn ghost" onClick={disconnect}>
          Disconnect
        </button>
      </div>
      {error && <div className="wallet-error">{error}</div>}
    </div>
  )
}