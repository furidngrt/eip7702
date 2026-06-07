import { useCallback, useState } from 'react'
import { type WalletClient, type PublicClient, type Address, type Hex, parseEther, encodeFunctionData, createPublicClient, http } from 'viem'
import { DELEGATE_ADDRESS, DELEGATE_ABI, RPC_URL } from '../config'

export interface ExecuteResult {
  success: boolean
  txHash?: Hex
  error?: string
  results?: Hex[]
}

// Create public client once (module-level, shared)
let _publicClient: PublicClient | null = null
function getPublicClient(): PublicClient {
  if (!_publicClient) {
    _publicClient = createPublicClient({
      transport: http(RPC_URL),
    })
  }
  return _publicClient
}

export function useDelegate(walletClient: WalletClient | null) {
  const [isExecuting, setIsExecuting] = useState(false)
  const [lastResult, setLastResult] = useState<ExecuteResult | null>(null)

  const executeBatch = useCallback(async (calls: Array<{ target: Address; value: bigint; callData: Hex }>) => {
    if (!walletClient) {
      return { success: false, error: 'Wallet not connected' }
    }

    setIsExecuting(true)
    setLastResult(null)

    try {
      const txHash = await walletClient.writeContract({
        address: DELEGATE_ADDRESS,
        abi: DELEGATE_ABI,
        functionName: 'executeBatch',
        args: [calls.map(c => ({ target: c.target, value: c.value, callData: c.callData }))],
        chain: walletClient.chain,
        account: walletClient.account!,
      } as any)

      const publicClient = getPublicClient()
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash })

      const result: ExecuteResult = {
        success: receipt.status === 'success',
        txHash,
      }

      setLastResult(result)
      return result
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Execution failed'
      const result: ExecuteResult = { success: false, error }
      setLastResult(result)
      return result
    } finally {
      setIsExecuting(false)
    }
  }, [walletClient])

  const executeWithSessionKey = useCallback(async (
    sessionKey: Address,
    nonce: bigint,
    calls: Array<{ target: Address; value: bigint; callData: Hex }>,
    signature: Hex
  ) => {
    if (!walletClient) {
      return { success: false, error: 'Wallet not connected' }
    }

    setIsExecuting(true)
    setLastResult(null)

    try {
      const txHash = await walletClient.writeContract({
        address: DELEGATE_ADDRESS,
        abi: DELEGATE_ABI,
        functionName: 'executeWithSessionKey',
        args: [sessionKey, nonce, calls.map(c => ({ target: c.target, value: c.value, callData: c.callData })), signature],
        chain: walletClient.chain,
        account: walletClient.account!,
      } as any)

      const publicClient = getPublicClient()
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash })

      const result: ExecuteResult = {
        success: receipt.status === 'success',
        txHash,
      }

      setLastResult(result)
      return result
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Session key execution failed'
      const result: ExecuteResult = { success: false, error }
      setLastResult(result)
      return result
    } finally {
      setIsExecuting(false)
    }
  }, [walletClient])

  const getSessionKeyInfo = useCallback(async (sessionKey: Address) => {
    const publicClient = getPublicClient()
    try {
      const result = await publicClient.readContract({
        address: DELEGATE_ADDRESS,
        abi: DELEGATE_ABI,
        functionName: 'getSessionKeyInfo',
        args: [sessionKey],
      }) as [boolean, bigint]
      return { active: result[0], expiry: result[1] }
    } catch {
      return null
    }
  }, [])

  const clearResult = useCallback(() => {
    setLastResult(null)
  }, [])

  return {
    executeBatch,
    executeWithSessionKey,
    getSessionKeyInfo,
    isExecuting,
    lastResult,
    clearResult,
  }
}

// Builder helpers
export const CallBuilder = {
  erc20Approve: (spender: Address, amount: bigint): Hex => {
    return encodeFunctionData({
      abi: [
        { name: 'approve', type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ type: 'bool' }] },
      ],
      functionName: 'approve',
      args: [spender, amount],
    })
  },

  erc20Transfer: (to: Address, amount: bigint): Hex => {
    return encodeFunctionData({
      abi: [
        { name: 'transfer', type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ type: 'bool' }] },
      ],
      functionName: 'transfer',
      args: [to, amount],
    })
  },

  nativeTransfer: (): Hex => '0x',

  customCall: (abi: any, functionName: string, args: any[]): Hex => {
    return encodeFunctionData({ abi, functionName, args })
  },
}

export function parseCallInput(call: { target: string; value: string; callData: string }) {
  return {
    target: call.target as Address,
    value: parseEther(call.value || '0'),
    callData: call.callData as Hex,
  }
}