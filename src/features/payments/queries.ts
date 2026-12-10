import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { paymentsSeed, listPayments, monthlyPaymentsSeed, listMonthlyPayments } from "./service";

export const paymentsKeys = {
  payments: ["payments", "payments"] as const,
  monthlyPayments: ["payments", "monthlyPayments"] as const,
};

export const usePayments = () => useQuery(mockQuery(paymentsKeys.payments, paymentsSeed, listPayments));
export const useMonthlyPayments = () => useQuery(mockQuery(paymentsKeys.monthlyPayments, monthlyPaymentsSeed, listMonthlyPayments));
