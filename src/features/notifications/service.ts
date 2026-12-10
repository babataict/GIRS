import { notifications } from "@/data/mock";

export type Notification = (typeof notifications)[number];

// Mock-backed for now. The seeds are the synchronous initialData for the query hooks.
export const notificationsSeed = notifications;
export const listNotifications = async (): Promise<Notification[]> => notifications;
