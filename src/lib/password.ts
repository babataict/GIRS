import { z } from "zod";

/** Mirrors the Supabase Auth policy in supabase/config.toml [FR-AUTH-03]. */
export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .regex(/[a-z]/, "Include a lowercase letter")
  .regex(/[A-Z]/, "Include an uppercase letter")
  .regex(/[0-9]/, "Include a digit");
