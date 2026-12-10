export const PALETTE = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--gold)", "var(--navy)"];
export const shortNaira = (naira: number) => (naira >= 1e9 ? `₦${(naira / 1e9).toFixed(1)}bn` : naira >= 1e6 ? `₦${(naira / 1e6).toFixed(1)}m` : naira >= 1e3 ? `₦${(naira / 1e3).toFixed(0)}k` : `₦${Math.round(naira)}`);

