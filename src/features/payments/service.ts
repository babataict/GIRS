import { payments, monthlyPayments } from "@/data/mock";

export type Payment = (typeof payments)[number];
export type MonthlyPayment = (typeof monthlyPayments)[number];

// Mock-backed for now. The seeds are the synchronous initialData for the query hooks.
export const paymentsSeed = payments;
export const listPayments = async (): Promise<Payment[]> => payments;
export const monthlyPaymentsSeed = monthlyPayments;
export const listMonthlyPayments = async (): Promise<MonthlyPayment[]> => monthlyPayments;
