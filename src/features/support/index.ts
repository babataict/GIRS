import { useQuery } from "@tanstack/react-query";
import { callFunction } from "@/lib/functions";
import { getSupabase, isAuthConfigured } from "@/lib/supabase";
import { CATEGORY_LABEL, HANDLER, SUPPORT_CATEGORIES, type SupportCategory } from "../../../supabase/functions/_shared/support.ts";

export { CATEGORY_LABEL, HANDLER, SUPPORT_CATEGORIES, type SupportCategory };

export const createTicket = (category: SupportCategory, subject: string, message: string) =>
  callFunction<{ ticket: { id: string; reference: string } }>("support", { action: "create", category, subject, message });
export const replyToTicket = (ticketId: string, message: string) => callFunction<{ status: string }>("support", { action: "reply", ticketId, message });
export const setTicketStatus = (ticketId: string, status: "open" | "resolved") => callFunction<object>("support", { action: "set-status", ticketId, status });

const TICKET_COLUMNS = "id, reference, category, subject, status, created_at, updated_at, taxpayers(display_name, lga)";

/** Taxpayer: their own tickets. Staff: the tickets their role and LGAs cover (RLS decides). */
export const useTickets = () =>
  useQuery({
    queryKey: ["support", "tickets"],
    enabled: isAuthConfigured,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("support_tickets").select(TICKET_COLUMNS).order("updated_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });

export const useTicketMessages = (ticketId: string | null) =>
  useQuery({
    queryKey: ["support", "messages", ticketId],
    enabled: isAuthConfigured && !!ticketId,
    queryFn: async () => {
      const { data, error } = await getSupabase().from("support_messages").select("id, author_role, body, created_at").eq("ticket_id", ticketId!).order("created_at");
      if (error) throw error;
      return data;
    },
  });

const MESSAGES: Record<string, string> = {
  too_many_tickets: "You have opened several tickets today. Please wait for a reply, or reply to an existing ticket.",
  forbidden: "You do not have access to this ticket.",
  not_found: "That ticket could not be found.",
  network: "We could not reach the server. Check your connection.",
};
export const supportMessage = (code: string) => MESSAGES[code] ?? "Something went wrong. Please try again.";
export const ROLE_LABEL: Record<string, string> = { taxpayer: "You", tax_officer: "Tax office", dpo: "Data Protection Officer", staff: "GIRS" };
export const STATUS_LABEL: Record<string, string> = { open: "Open", answered: "Answered", resolved: "Closed" };
