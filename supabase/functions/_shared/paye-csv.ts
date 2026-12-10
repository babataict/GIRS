// PAYE schedule upload for employers [FR-FILE-05]. Data minimisation: the schedule carries an
// employer-chosen reference and gross pay per employee, never names, NINs or TINs.
import { nairaToKobo } from "./filing.ts";

export const MAX_SCHEDULE_ROWS = 5000;

export type ScheduleResult =
  | { ok: true; employeeCount: number; totalGrossKobo: number }
  | { ok: false; errors: string[] };

export function parsePayeSchedule(text: string): ScheduleResult {
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // strip a UTF-8 byte-order mark
  const lines = body.split(/\r?\n/).filter((l) => l.trim() !== "");
  const errors: string[] = [];
  if (lines.length === 0) return { ok: false, errors: ["The file is empty"] };

  const header = (lines[0] ?? "").split(",").map((h) => h.trim().toLowerCase());
  if (header.length !== 2 || header[0] !== "employee_ref" || header[1] !== "gross_naira") {
    return { ok: false, errors: ["The first line must be: employee_ref,gross_naira"] };
  }
  if (lines.length - 1 > MAX_SCHEDULE_ROWS) return { ok: false, errors: [`At most ${MAX_SCHEDULE_ROWS} employees per schedule`] };
  if (lines.length === 1) return { ok: false, errors: ["The schedule has no employees"] };

  const seen = new Set<string>();
  let total = 0;
  lines.slice(1).forEach((line, i) => {
    const row = i + 2; // 1-based, counting the header
    if (errors.length >= 10) return;
    if (line.includes('"')) return void errors.push(`Row ${row}: quoted fields are not supported`);
    const parts = line.split(",");
    if (parts.length !== 2) return void errors.push(`Row ${row}: expected 2 columns`);
    const ref = (parts[0] ?? "").trim();
    // The reference pattern also rejects leading = + - @ (spreadsheet formula injection).
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(ref)) return void errors.push(`Row ${row}: employee_ref must be 1-40 letters, digits, . _ -`);
    if (seen.has(ref)) return void errors.push(`Row ${row}: duplicate employee_ref ${ref}`);
    seen.add(ref);
    const kobo = nairaToKobo(parts[1] ?? "");
    if (kobo === null || (parts[1] ?? "").trim() === "") return void errors.push(`Row ${row}: gross_naira must be a non-negative amount`);
    total += kobo;
  });

  if (errors.length) return { ok: false, errors };
  return Number.isSafeInteger(total) ? { ok: true, employeeCount: seen.size, totalGrossKobo: total } : { ok: false, errors: ["Total is too large"] };
}
