import { useState, useCallback } from 'react'
import { useDelegate } from '../hooks/useDelegate'
import { useWallet } from '../hooks/useWallet'
import { useBatchCalls } from '../hooks/useBatchCalls'
import { parseCallInput } from '../hooks/useDelegate'
import { type Address, type Hex } from 'viem'

interface SessionKeyPanelProps {
  enabled: boolean
}

export function SessionKeyPanel({ enabled }: SessionKeyPanelProps) {
  const { walletClient, isConnected } = useWallet()
  const { calls } = useBatchCalls()
  const { executeWithSessionKey, getSessionKeyInfo, isExecuting, lastResult, clearResult } = useDelegate(
    walletClient
  )

  const [sessionKey, setSessionKey] = useState<Address>('0x0000000000000000000000000000000000000000' as Address)
  const [nonce, setNonce] = useState('0')
  const [signature, setSignature] = useState<Hex>('0x')
  const [keyInfo, setKeyInfo] = useState<{ active: boolean; expiry: bigint } | null>(null)
  const [isChecking, setIsChecking] = useState(false)

  const handleCheckKey = useCallback(async () => {
    if (!sessionKey || sessionKey === ('0x' + '0'.repeat(40)) as Address) return
    setIsChecking(true)
    const info = await getSessionKeyInfo(sessionKey)
    setKeyInfo(info)
    setIsChecking(false)
  }, [sessionKey, getSessionKeyInfo])

  const handleExecute = async () => {
    if (!walletClient || !sessionKey || !signature) return

    const parsedCalls = calls.map(parseCallInput)
    await executeWithSessionKey(
      sessionKey,
      BigInt(nonce),
      parsedCalls,
      signature
    )
  }

  const canExecute = enabled && isConnected && sessionKey !== ('0x' + '0'.repeat(40)) as Address && signature !== '0x' && calls.length > 0

  if (!enabled) {
    return (
      <div className="session-panel disabled">
        <p>Connect wallet to manage session keys</p>
      </div>
    )
  }

  return (
    <div className="session-panel">
      <h4>Session Key Execution</h4>
      
      <div className="session-fields">
        <div className="field-group">
          <label>Session Key Address</label>
          <input
            type="text"
            placeholder="0x..."
            value={sessionKey}
            onChange={(e) => setSessionKey(e.target.value as Address)}
            className="address-input"
          />
        </div>

        <div className="field-group">
          <label>Nonce</label>
          <input
            type="number"
            min="0"
            value={nonce}
            onChange={(e) => setNonce(e.target.value)}
            className="value-input"
          />
        </div>

        <div className="field-group full-width">
          <label>Signature (from session key)</label>
          <input
            type="text"
            placeholder="0x..."
            value={signature}
            onChange={(e) => setSignature(e.target.value as Hex)}
            className="calldata-input"
            spellCheck={false}
          />
        </div>

        <div className="field-actions">
          <button className="btn secondary" onClick={handleCheckKey} disabled={isChecking}>
            {isChecking ? 'Checking...' : 'Check Key Info'}
          </button>
        </div>
      </div>

      {keyInfo && (
        <div className="key-info">
          <div className={`key-status ${keyInfo.active ? 'active' : 'inactive'}`}>
            {keyInfo.active ? '🟢 Active' : '🔴 Inactive'}
          </div>
          <div className="key-expiry">
            Expiry: {keyInfo.expiry > 0n 
              ? new Date(Number(keyInfo.expiry) * 1000).toLocaleString() 
              : 'No expiry'}
          </div>
        </div>
      )}

      <button
        className={`btn execute-btn session-execute ${isExecuting ? 'executing' : ''} ${!canExecute ? 'disabled' : ''}`}
        onClick={handleExecute}
        disabled={!canExecute || isExecuting}
      >
        {isExecuting ? (
          <>
            <span className="spinner"></span>
            Executing with Session Key...
          </>
        ) : (
          'Execute with Session Key'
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
          {lastResult.error && <div className="error-msg">{lastResult.error}</div>}
        </div>
      )}
    </div>
  )
}