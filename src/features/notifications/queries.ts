import { useQuery } from "@tanstack/react-query";
import { mockQuery } from "@/features/mock-query";
import { notificationsSeed, listNotifications } from "./service";

export const notificationsKeys = {
  notifications: ["notifications", "notifications"] as const,
};

export const useNotifications = () => useQuery(mockQuery(notificationsKeys.notifications, notificationsSeed, listNotifications));
