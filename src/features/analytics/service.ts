import { revenueByType, revenueByLga, monthlyRevenue } from "@/data/mock";

export type RevenueByType = (typeof revenueByType)[number];
export type RevenueByLga = (typeof revenueByLga)[number];
export type MonthlyRevenue = (typeof monthlyRevenue)[number];

// Mock-backed for now. The seeds are the synchronous initialData for the query hooks.
export const revenueByTypeSeed = revenueByType;
export const listRevenueByType = async (): Promise<RevenueByType[]> => revenueByType;
export const revenueByLgaSeed = revenueByLga;
export const listRevenueByLga = async (): Promise<RevenueByLga[]> => revenueByLga;
export const monthlyRevenueSeed = monthlyRevenue;
export const listMonthlyRevenue = async (): Promise<MonthlyRevenue[]> => monthlyRevenue;
