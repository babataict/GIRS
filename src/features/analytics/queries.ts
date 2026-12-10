import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { revenueByTypeSeed, listRevenueByType, revenueByLgaSeed, listRevenueByLga, monthlyRevenueSeed, listMonthlyRevenue } from "./service";

export const analyticsKeys = {
  revenueByType: ["analytics", "revenueByType"] as const,
  revenueByLga: ["analytics", "revenueByLga"] as const,
  monthlyRevenue: ["analytics", "monthlyRevenue"] as const,
};

export const useRevenueByType = () => useQuery(mockQuery(analyticsKeys.revenueByType, revenueByTypeSeed, listRevenueByType));
export const useRevenueByLga = () => useQuery(mockQuery(analyticsKeys.revenueByLga, revenueByLgaSeed, listRevenueByLga));
export const useMonthlyRevenue = () => useQuery(mockQuery(analyticsKeys.monthlyRevenue, monthlyRevenueSeed, listMonthlyRevenue));
