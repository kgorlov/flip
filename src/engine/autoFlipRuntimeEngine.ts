import type { SandboxTrade } from '../core/types/sandboxTrading';

export const isExecutableAutoFlipTrade = (trade: SandboxTrade): boolean =>
  trade.trigger === 'AUTO_FLIP' && (trade.status === 'FILLED' || trade.status === 'PARTIAL');

export const hasExecutableAutoFlipTrade = (trades: SandboxTrade[]): boolean =>
  trades.some(isExecutableAutoFlipTrade);
