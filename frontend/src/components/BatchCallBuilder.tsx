import { useBatchCalls } from '../hooks/useBatchCalls'

export function BatchCallBuilder() {
  const {
    calls,
    addCall,
    removeCall,
    updateCall,
    clearAll,
    presets,
    applyPreset,
    totalValue,
    isValid,
  } = useBatchCalls()

  const handleTargetChange = (id: string, value: string) => {
    const formatted = value.startsWith('0x') ? value : `0x${value.padStart(40, '0')}`
    updateCall(id, 'target', formatted)
  }

  return (
    <div className="batch-builder">
      <div className="batch-header">
        <h3>Batch Calls ({calls.length})</h3>
        <div className="batch-summary">
          <span>Total Value: <strong>{totalValue.toFixed(6)} ETH</strong></span>
          <span className={isValid ? 'valid' : 'invalid'}>
            {isValid ? '✓ Valid' : '✗ Invalid'}
          </span>
        </div>
      </div>

      <div className="calls-list">
        {calls.map((call, index) => (
          <div key={call.id} className="call-row">
            <div className="call-header">
              <span className="call-index">#{index + 1}</span>
              <input
                type="text"
                placeholder="Description (optional)"
                value={call.description}
                onChange={(e) => updateCall(call.id, 'description', e.target.value)}
                className="call-description"
              />
              {calls.length > 1 && (
                <button
                  className="btn-icon danger"
                  onClick={() => removeCall(call.id)}
                  title="Remove call"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="call-fields">
              <div className="field-group">
                <label>Target Address</label>
                <input
                  type="text"
                  placeholder="0x..."
                  value={call.target}
                  onChange={(e) => handleTargetChange(call.id, e.target.value)}
                  className="address-input"
                />
              </div>

              <div className="field-group">
                <label>Value (ETH)</label>
                <input
                  type="number"
                  step="0.000001"
                  min="0"
                  value={call.value}
                  onChange={(e) => updateCall(call.id, 'value', e.target.value)}
                  className="value-input"
                />
              </div>

              <div className="field-group full-width">
                <label>Call Data (hex)</label>
                <input
                  type="text"
                  placeholder="0x..."
                  value={call.callData}
                  onChange={(e) => {
                    const v = e.target.value
                    updateCall(call.id, 'callData', v.startsWith('0x') ? v : `0x${v}`)
                  }}
                  className="calldata-input"
                  spellCheck={false}
                />
              </div>
            </div>

            <div className="preset-buttons">
              <span className="preset-label">Quick presets:</span>
              {(Object.keys(presets) as Array<keyof typeof presets>).map((name) => (
                <button
                  key={name}
                  className="preset-btn"
                  onClick={() => applyPreset(index, name)}
                  title={`Apply ${name} preset`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="batch-actions">
        <button className="btn secondary" onClick={addCall}>
          + Add Call
        </button>
        {calls.length > 1 && (
          <button className="btn ghost" onClick={clearAll}>
            Clear All
          </button>
        )}
      </div>
    </div>
  )
}