import { publicRestHeaders } from '../../antiDetection/headers';

interface MexcContractDetailResponse {
  success: boolean;
  data: Array<{
    symbol: string;
    maxLeverage?: number;
  }>;
}

const MEXC_CONTRACT_REST = 'https://contract.mexc.com';

const contractSymbolToSpotSymbol = (symbol: string): string => symbol.replace('_', '');

export const fetchMexcContractLeverageCaps = async (): Promise<Map<string, number>> => {
  const response = await fetch(`${MEXC_CONTRACT_REST}/api/v1/contract/detail`, {
    headers: publicRestHeaders()
  });
  if (!response.ok) throw new Error(`MEXC contract detail failed: ${response.status}`);
  const payload = (await response.json()) as MexcContractDetailResponse;
  const caps = new Map<string, number>();
  for (const contract of payload.data ?? []) {
    if (contract.maxLeverage && contract.symbol.endsWith('_USDT')) {
      caps.set(contractSymbolToSpotSymbol(contract.symbol), contract.maxLeverage);
    }
  }
  return caps;
};
