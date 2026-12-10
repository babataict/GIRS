import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { returnsQueueSeed, listReturnsQueue } from "./service";

export const returnsKeys = {
  returnsQueue: ["returns", "returnsQueue"] as const,
};

export const useReturnsQueue = () => useQuery(mockQuery(returnsKeys.returnsQueue, returnsQueueSeed, listReturnsQueue));
