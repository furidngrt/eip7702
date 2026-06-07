import { sepolia } from 'viem/chains'

export const DELEGATE_ADDRESS = '0x44fde9677df9bed2cc139db800be691f8020a1fc' as const

export const DELEGATE_ABI = [
  {
    type: 'function',
    name: 'executeBatch',
    inputs: [{
      name: 'calls',
      type: 'tuple[]',
      internalType: 'struct UniversalDelegate.Call[]',
      components: [
        { name: 'target', type: 'address', internalType: 'address' },
        { name: 'value', type: 'uint256', internalType: 'uint256' },
        { name: 'callData', type: 'bytes', internalType: 'bytes' },
      ],
    }],
    outputs: [{ name: 'results', type: 'bytes[]', internalType: 'bytes[]' }],
    stateMutability: 'payable',
  },
  {
    type: 'function',
    name: 'executeWithSessionKey',
    inputs: [
      { name: 'sessionKey', type: 'address', internalType: 'address' },
      { name: 'nonce', type: 'uint256', internalType: 'uint256' },
      {
        name: 'calls',
        type: 'tuple[]',
        internalType: 'struct UniversalDelegate.Call[]',
        components: [
          { name: 'target', type: 'address', internalType: 'address' },
          { name: 'value', type: 'uint256', internalType: 'uint256' },
          { name: 'callData', type: 'bytes', internalType: 'bytes' },
        ],
      },
      { name: 'signature', type: 'bytes', internalType: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'getSessionKeyInfo',
    inputs: [{ name: 'sessionKey', type: 'address', internalType: 'address' }],
    outputs: [
      { name: 'active', type: 'bool', internalType: 'bool' },
      { name: 'expiry', type: 'uint256', internalType: 'uint256' },
    ],
    stateMutability: 'view',
  },
] as const

export const WALLET_ADDRESSES = [
  '0xdAF25098fb6b4E55704B81f9d1fe9FFD5ca72e9A',
  '0x389209308017bc08C47474459324c14cd01a8D43',
  '0x3bF8d3eEd7d7dCB20577142a55834cdCC9e03f07',
  '0xEbf49D592Ae3484647A0228A5F0eb1AD945E3a7f',
  '0x1E07184EE94a8BdB3bB6A0F8dbA6bE498bc80965',
  '0x92D9A5471B8D12414D2ba8c304eabB2e336c94b4',
  '0xA0e97F2eF82f3a88887A39b40f0f10E35A16Ed38',
  '0x9A11681828dDd9075D2d2055B728E43c2FE521b7',
  '0x5a3AdD8d9Ec8d12aD5f2763c87e5c402661d056f',
  '0x4E6f103f740eE6E53548E43515bBbD7F38723F41',
] as const

export const CHAIN = sepolia
export const RPC_URL = 'https://ethereum-sepolia-rpc.publicnode.com'