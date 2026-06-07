import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react'
import { createWalletClient, custom, type WalletClient, type Address, type Chain } from 'viem'
import { CHAIN } from '../config'

interface WalletState {
  address: Address | null
  walletClient: WalletClient | null
  isConnecting: boolean
  error: string | null
  chainId: number | null
}

interface WalletContextValue extends WalletState {
  connect: () => void
  disconnect: () => void
  switchChain: (targetChain?: Chain) => Promise<void>
  isConnected: boolean
  isWrongChain: boolean
}

const WalletContext = createContext<WalletContextValue | null>(null)

export function WalletProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WalletState>({
    address: null,
    walletClient: null,
    isConnecting: false,
    error: null,
    chainId: null,
  })

  const connect = useCallback(async () => {
    if (typeof window === 'undefined' || !window.ethereum) {
      setState(prev => ({ ...prev, error: 'MetaMask not installed' }))
      return
    }
    setState(prev => ({ ...prev, isConnecting: true, error: null }))
    try {
      const wc = createWalletClient({ chain: CHAIN, transport: custom(window.ethereum) })
      const [address] = await wc.getAddresses()
      const chainId = await wc.getChainId()
      setState({ address, walletClient: wc, isConnecting: false, error: null, chainId })
    } catch (err) {
      setState(prev => ({
        ...prev, isConnecting: false,
        error: err instanceof Error ? err.message : 'Failed to connect',
      }))
    }
  }, [])

  const disconnect = useCallback(() => {
    setState({ address: null, walletClient: null, isConnecting: false, error: null, chainId: null })
  }, [])

  const switchChain = useCallback(async (targetChain: Chain = CHAIN) => {
    if (!window.ethereum) return
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${targetChain.id.toString(16)}` }],
      })
    } catch (err: any) {
      if (err.code === 4902) {
        await window.ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: `0x${targetChain.id.toString(16)}`,
            chainName: targetChain.name,
            nativeCurrency: targetChain.nativeCurrency,
            rpcUrls: targetChain.rpcUrls.default.http,
            blockExplorerUrls: targetChain.blockExplorers?.default.url ? [targetChain.blockExplorers.default.url] : [],
          }],
        })
      }
    }
  }, [])

  // Setup MetaMask event listeners once
  useEffect(() => {
    if (typeof window === 'undefined' || !window.ethereum) return

    const handleAccountsChanged = (accounts: string[]) => {
      if (accounts.length === 0) {
        setState({ address: null, walletClient: null, isConnecting: false, error: null, chainId: null })
      } else {
        // Reconnect to get fresh wallet client
        connect()
      }
    }

    const handleChainChanged = (chainIdHex: string) => {
      const newChainId = parseInt(chainIdHex, 16)
      setState(prev => ({ ...prev, chainId: newChainId }))
    }

    window.ethereum.on('accountsChanged', handleAccountsChanged)
    window.ethereum.on('chainChanged', handleChainChanged)

    // Auto-reconnect if already authorized
    window.ethereum.request({ method: 'eth_accounts' }).then((accounts: string[]) => {
      if (accounts.length > 0) connect()
    })

    return () => {
      window.ethereum?.removeListener?.('accountsChanged', handleAccountsChanged)
      window.ethereum?.removeListener?.('chainChanged', handleChainChanged)
    }
  }, [connect])

  const value: WalletContextValue = {
    ...state,
    connect,
    disconnect,
    switchChain,
    isConnected: !!state.address,
    isWrongChain: state.chainId !== null && state.chainId !== CHAIN.id,
  }

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export function useWallet() {
  const ctx = useContext(WalletContext)
  if (!ctx) throw new Error('useWallet must be used within WalletProvider')
  return ctx
}

declare global {
  interface Window {
    ethereum?: any
  }
}