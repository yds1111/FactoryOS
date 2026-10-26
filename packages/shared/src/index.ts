export const PRODUCT_NAME = 'FactoryOS';
export const BUSINESS_DEFAULTS = { baseCurrency: 'CNY', timeZone: 'Asia/Shanghai', locale: 'zh-CN' } as const;
export function businessDate(at = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_DEFAULTS.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}
export interface HealthResponse {
  status: 'ok';
  service: 'factoryos-api';
}
