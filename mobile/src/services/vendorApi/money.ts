/** Settlements, ledger and monthly statement from the shop backend. Read only. Pure rules are in moneyRules.ts. */
import { vendorFetch } from './http';
import {
  normalizeLedger,
  normalizeSettlementDetail,
  normalizeSettlementList,
  normalizeStatement,
} from './moneyRules';

export * from './moneyRules';

export const moneyApi = {
  settlements: async (cursor?: string) =>
    normalizeSettlementList(await vendorFetch<unknown>(`/api/vendor/settlements?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)),
  settlement: async (id: string) => normalizeSettlementDetail(await vendorFetch<unknown>(`/api/vendor/settlements/${encodeURIComponent(id)}`)),
  ledger: async (from: string, to: string, cursor?: string) =>
    normalizeLedger(
      await vendorFetch<unknown>(`/api/vendor/ledger?from=${from}&to=${to}&limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`),
    ),
  statement: async (month: string) => normalizeStatement(await vendorFetch<unknown>(`/api/vendor/statement?month=${encodeURIComponent(month)}`)),
};
