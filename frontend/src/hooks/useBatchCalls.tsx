import { createContext, useContext, useState, useCallback, useMemo, type ReactNode } from 'react'
import { type Address, type Hex } from 'viem'

export interface BatchCall {
  id: string
  target: Address
  value: string
  callData: Hex
  description: string
}

const presets = {
  'ERC20 Approve': {
    target: '' as Address,
    value: '0',
    callData: '0x' as Hex,
    description: 'ERC20 approve(spender, amount)',
  },
  'ERC20 Transfer': {
    target: '' as Address,
    value: '0',
    callData: '0x' as Hex,
    description: 'ERC20 transfer(to, amount)',
  },
  'Native Transfer': {
    target: '' as Address,
    value: '0.001',
    callData: '0x' as Hex,
    description: 'Send native ETH',
  },
  'Contract Call': {
    target: '' as Address,
    value: '0',
    callData: '0x' as Hex,
    description: 'Custom contract call',
  },
} as const

interface BatchContextValue {
  calls: BatchCall[]
  addCall: () => void
  removeCall: (id: string) => void
  updateCall: (id: string, field: keyof BatchCall, value: string) => void
  clearAll: () => void
  applyPreset: (index: number, presetKey: keyof typeof presets) => void
  totalValue: number
  isValid: boolean
  presets: typeof presets
}

const BatchContext = createContext<BatchContextValue | null>(null)

export function BatchProvider({ children }: { children: ReactNode }) {
  const [calls, setCalls] = useState<BatchCall[]>([
    {
      id: '1',
      target: '0x0000000000000000000000000000000000000000' as Address,
      value: '0',
      callData: '0x',
      description: '',
    },
  ])

  const addCall = useCallback(() => {
    setCalls(prev => [...prev, {
      id: Date.now().toString(),
      target: '0x0000000000000000000000000000000000000000' as Address,
      value: '0',
      callData: '0x',
      description: '',
    }])
  }, [])

  const removeCall = useCallback((id: string) => {
    setCalls(prev => prev.filter(c => c.id !== id))
  }, [])

  const updateCall = useCallback((id: string, field: keyof BatchCall, value: string) => {
    setCalls(prev => prev.map(c => c.id === id ? { ...c, [field]: value } : c))
  }, [])

  const clearAll = useCallback(() => {
    setCalls([{
      id: '1',
      target: '0x0000000000000000000000000000000000000000' as Address,
      value: '0',
      callData: '0x',
      description: '',
    }])
  }, [])

  const applyPreset = useCallback((index: number, presetKey: keyof typeof presets) => {
    const preset = presets[presetKey]
    setCalls(prev => prev.map((c, i) => i === index ? { ...c, ...preset, id: c.id } : c))
  }, [])

  const totalValue = useMemo(
    () => calls.reduce((sum, c) => sum + parseFloat(c.value || '0'), 0),
    [calls]
  )

  const isValid = useMemo(
    () => calls.every(c =>
      c.target !== ('0x' + '0'.repeat(40) as Address) &&
      c.target.length === 42 &&
      c.callData.startsWith('0x') &&
      c.callData.length >= 2
    ),
    [calls]
  )

  const ctxValue = useMemo(() => ({
    calls, addCall, removeCall, updateCall, clearAll, applyPreset,
    totalValue, isValid, presets,
  }), [calls, addCall, removeCall, updateCall, clearAll, applyPreset, totalValue, isValid])

  return (
    <BatchContext.Provider value={ctxValue}>
      {children}
    </BatchContext.Provider>
  )
}

export function useBatchCalls() {
  const ctx = useContext(BatchContext)
  if (!ctx) throw new Error('useBatchCalls must be used within BatchProvider')
  return ctx
}