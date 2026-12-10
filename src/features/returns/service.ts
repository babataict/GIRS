import { returnsQueue } from "@/data/mock";

export type ReturnRecord = (typeof returnsQueue)[number];

// Mock-backed for now. The seeds are the synchronous initialData for the query hooks.
export const returnsQueueSeed = returnsQueue;
export const listReturnsQueue = async (): Promise<ReturnRecord[]> => returnsQueue;
