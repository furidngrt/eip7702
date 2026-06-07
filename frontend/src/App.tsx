import { WalletButton } from './components/WalletButton'
import { BatchCallBuilder } from './components/BatchCallBuilder'
import { ExecutePanel } from './components/ExecutePanel'
import { SessionKeyPanel } from './components/SessionKeyPanel'
import { useWallet } from './hooks/useWallet'
import { WalletProvider } from './hooks/useWallet'
import { BatchProvider } from './hooks/useBatchCalls'
import { WALLET_ADDRESSES, DELEGATE_ADDRESS } from './config'
import './App.css'

function AppInner() {
  const { isConnected, isWrongChain } = useWallet()
  const enabled = isConnected && !isWrongChain

  return (
    <BatchProvider>
      <div className="app">
        <header className="app-header">
          <div className="header-left">
            <h1>EIP-7702 Delegate</h1>
            <span className="network-badge">Sepolia Testnet</span>
          </div>
          <WalletButton />
        </header>

        <main className="app-main">
          <section className="section">
            <h2>Delegate Contract</h2>
            <div className="contract-info">
              <code>{DELEGATE_ADDRESS}</code>
              <button className="btn-copy" onClick={() => navigator.clipboard.writeText(DELEGATE_ADDRESS)}>
                Copy
              </button>
            </div>
          </section>

          <section className="section">
            <h2>Pre-funded Wallets (for testing)</h2>
            <div className="wallet-list">
              {WALLET_ADDRESSES.map((addr, i) => (
                <div key={i} className="wallet-item">
                  <code>{addr}</code>
                  <button className="btn-copy small" onClick={() => navigator.clipboard.writeText(addr)}>
                    Copy
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="section">
            <BatchCallBuilder />
          </section>

          <section className="section">
            <ExecutePanel enabled={enabled} />
          </section>

          <section className="section">
            <SessionKeyPanel enabled={enabled} />
          </section>
        </main>

        <footer className="app-footer">
          <p>EIP-7702 Delegate Frontend — Built with React + Vite + viem</p>
          <p className="rpc-info">RPC: <code>https://ethereum-sepolia-rpc.publicnode.com</code></p>
        </footer>
      </div>
    </BatchProvider>
  )
}

function App() {
  return (
    <WalletProvider>
      <AppInner />
    </WalletProvider>
  )
}

export default App