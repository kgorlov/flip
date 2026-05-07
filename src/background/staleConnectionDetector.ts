import type { ConnectionStatus } from '../core/types/market';

export const detectConnectionStatus = (
  status: ConnectionStatus,
  lastEventAt: number,
  staleAfterMs: number,
  now = Date.now()
): ConnectionStatus => {
  if (status !== 'connected') return status;
  return now - lastEventAt > staleAfterMs ? 'stale' : 'connected';
};
