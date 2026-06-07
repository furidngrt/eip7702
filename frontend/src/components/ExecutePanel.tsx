import { useDelegate, parseCallInput } from '../hooks/useDelegate'
import { useBatchCalls } from '../hooks/useBatchCalls'
import { useWallet } from '../hooks/useWallet'

interface ExecutePanelProps {
  enabled: boolean
}

export function ExecutePanel({ enabled }: ExecutePanelProps) {
  const { walletClient, isConnected, isWrongChain } = useWallet()
  const { calls, isValid } = useBatchCalls()
  const {
    executeBatch,
    isExecuting,
    lastResult,
    clearResult,
  } = useDelegate(walletClient)

  const canExecute = enabled && isConnected && !isWrongChain && isValid && calls.length > 0

  const handleExecute = async () => {
    const parsedCalls = calls.map(parseCallInput)
    await executeBatch(parsedCalls)
  }

  if (!enabled) {
    return (
      <div className="execute-panel disabled">
        <p>Connect wallet to enable execution</p>
      </div>
    )
  }

  return (
    <div className="execute-panel">
      <div className="execute-status">
        {!isConnected && <span className="status disconnected">Wallet not connected</span>}
        {isConnected && isWrongChain && <span className="status wrong-chain">Wrong network (need Sepolia)</span>}
        {isConnected && !isWrongChain && !isValid && <span className="status invalid">Invalid call data</span>}
        {isConnected && !isWrongChain && isValid && calls.length === 0 && <span className="status empty">Add at least one call</span>}
        {canExecute && <span className="status ready">Ready to execute</span>}
      </div>

      <button
        className={`btn execute-btn ${isExecuting ? 'executing' : ''} ${!canExecute ? 'disabled' : ''}`}
        onClick={handleExecute}
        disabled={!canExecute || isExecuting}
      >
        {isExecuting ? (
          <>
            <span className="spinner"></span>
            Executing...
          </>
        ) : (
          'Execute Batch'
        )}
      </button>

      {lastResult && (
        <div className={`result ${lastResult.success ? 'success' : 'error'}`}>
          <div className="result-header">
            <span>{lastResult.success ? '✓ Success' : '✗ Failed'}</span>
            <button className="btn-icon" onClick={clearResult}>✕</button>
          </div>
          {lastResult.txHash && (
            <div className="tx-hash">
              <label>Transaction:</label>
              <a
                href={`https://sepolia.etherscan.io/tx/${lastResult.txHash}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {lastResult.txHash.slice(0, 10)}...{lastResult.txHash.slice(-8)}
              </a>
            </div>
          )}
          {lastResult.error && (
            <div className="error-msg">{lastResult.error}</div>
          )}
          {lastResult.results && lastResult.results.length > 0 && (
            <div className="results">
              <label>Return Data:</label>
              <pre>{lastResult.results.join('\n')}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}