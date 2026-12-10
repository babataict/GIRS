import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { revealOwnField, type RevealableField } from "@/features/taxpayer";

/**
 * A masked value with an eye icon. The full value is fetched only when the user asks, through
 * the reveal-own-pii function, which records every reveal in the access log [FR-PROF-02].
 */
export function RevealValue({ masked, field }: { masked: string; field: RevealableField }) {
  const [full, setFull] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (shown) return setShown(false);
    if (full === null) {
      setBusy(true);
      const value = await revealOwnField(field);
      setBusy(false);
      if (value === null) return void toast.error("Could not reveal this value. Please try again.");
      setFull(value);
    }
    setShown(true);
  };

  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-sm">
      {shown && full !== null ? full : masked}
      <button
        type="button"
        disabled={busy}
        onClick={() => void toggle()}
        className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
        aria-label={shown ? "Hide value" : "Reveal value"}
      >
        {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}
