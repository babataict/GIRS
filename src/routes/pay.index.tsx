import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Building2, Search, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";
import { PublicLayout } from "@/layouts/PublicLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatKobo } from "@/lib/format";
import { isDemoMode } from "@/lib/supabase";
import type { Method } from "@/features/payments";
import {
  payCatalogue, payExisting, payLookup, payMessage, payNew, payOutstanding, rememberClaim,
  type CatMda, type CatSubhead, type Match, type OwedItem, type Payer,
} from "@/features/public-pay";

export const Route = createFileRoute("/pay/")({
  head: () => ({
    meta: [
      { title: "Pay tax — GIRS e-Tax" },
      { name: "description", content: "Pay Gombe State taxes and fees without signing in, using your TIN, phone, email or name." },
    ],
  }),
  component: PayPage,
});

const METHODS: [Method, string][] = [["card", "Card"], ["bank_transfer", "Bank transfer"], ["ussd", "USSD"]];

function PayPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
        <h1 className="font-display text-[28px] leading-tight">Pay tax</h1>
        <p className="mt-2 text-sm text-muted-foreground">Pay Gombe State taxes and fees without signing in. Card details are entered on the payment processor's secure page, never on this site.</p>
        {isDemoMode ? (
          <p className="card-soft mt-6 p-5 text-sm">Online payment is available once the system is connected to its server.</p>
        ) : (
          <Tabs defaultValue="registered" className="mt-6">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="registered">I have a TIN</TabsTrigger>
              <TabsTrigger value="guest">I am not registered</TabsTrigger>
            </TabsList>
            <TabsContent value="registered"><Registered /></TabsContent>
            <TabsContent value="guest"><Guest /></TabsContent>
          </Tabs>
        )}
        <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Details you enter are encrypted. Names in search results are partly hidden to protect taxpayers.</p>
      </div>
    </PublicLayout>
  );
}

function MethodSelect({ value, onChange }: { value: Method; onChange: (m: Method) => void }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="pay-method">Payment method</Label>
      <Select value={value} onValueChange={(v) => onChange(v as Method)}>
        <SelectTrigger id="pay-method" className="w-full sm:w-56"><SelectValue /></SelectTrigger>
        <SelectContent>{METHODS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

/** Pick MDA > revenue head > sub-head and, for a variable fee, enter the amount. */
function FeePicker({ onChange }: { onChange: (v: { subhead: CatSubhead | null; amountKobo: number | null }) => void }) {
  const cat = useQuery({ queryKey: ["public-catalogue"], queryFn: async () => { const r = await payCatalogue(); if (!r.ok) throw new Error(r.error); return r.mdas; }, staleTime: 60_000 });
  const [mdaId, setMda] = useState(""), [headId, setHead] = useState(""), [subId, setSub] = useState(""), [naira, setNaira] = useState("");
  const mda: CatMda | undefined = cat.data?.find((m) => m.id === mdaId);
  const head = mda?.heads.find((h) => h.id === headId);
  const sub = head?.subheads.find((s) => s.id === subId) ?? null;
  const amountKobo = sub?.amountType === "variable" && /^\d+(\.\d{1,2})?$/.test(naira) ? Math.round(Number(naira) * 100) : null;
  useEffect(() => { onChange({ subhead: sub, amountKobo: sub?.amountType === "fixed" ? sub.fixedKobo : amountKobo }); }, [sub, amountKobo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (cat.isLoading) return <p className="text-sm text-muted-foreground">Loading services…</p>;
  if (cat.isError || !cat.data?.length) return <p className="text-sm text-muted-foreground">No payable services are available right now.</p>;
  const pick = (label: string, id: string, value: string, set: (v: string) => void, items: { id: string; name: string }[], disabled = false) => (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={set} disabled={disabled}>
        <SelectTrigger id={id}><SelectValue placeholder={`Choose ${label.toLowerCase()}`} /></SelectTrigger>
        <SelectContent>{items.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
  return (
    <div className="grid gap-4">
      {pick("MDA", "fee-mda", mdaId, (v) => { setMda(v); setHead(""); setSub(""); }, cat.data)}
      {pick("Revenue head", "fee-head", headId, (v) => { setHead(v); setSub(""); }, mda?.heads ?? [], !mda)}
      {pick("Fee", "fee-sub", subId, setSub, head?.subheads ?? [], !head)}
      {sub?.amountType === "fixed" && <p className="text-sm">Amount: <strong>{formatKobo(sub.fixedKobo ?? 0)}</strong></p>}
      {sub?.amountType === "variable" && (
        <div className="grid gap-1.5">
          <Label htmlFor="fee-amount">Amount (₦)</Label>
          <Input id="fee-amount" inputMode="decimal" value={naira} onChange={(e) => setNaira(e.target.value)} placeholder="0.00" className="sm:w-56" />
          <p className="text-xs text-muted-foreground">
            {sub.minKobo || sub.maxKobo ? `Allowed: ${sub.minKobo ? `from ${formatKobo(sub.minKobo)}` : ""} ${sub.maxKobo ? `up to ${formatKobo(sub.maxKobo)}` : ""}` : "Enter the amount you are paying."}
          </p>
        </div>
      )}
    </div>
  );
}

function go(r: Awaited<ReturnType<typeof payNew>>, setBusy: (b: boolean) => void) {
  if (!r.ok) { setBusy(false); return void toast.error(payMessage(r.error)); }
  rememberClaim(r.reference, r.claim);
  window.location.assign(r.authorizationUrl); // hosted checkout: card details never reach this site
}

function Registered() {
  const [q, setQ] = useState(""), [matches, setMatches] = useState<Match[] | null>(null), [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Match | null>(null);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await payLookup(q);
    setBusy(false);
    if (!r.ok) return void toast.error(r.error === "validation" ? "Enter at least 3 characters." : payMessage(r.error));
    setMatches(r.matches);
  };

  if (picked) return <Account match={picked} onBack={() => setPicked(null)} />;
  return (
    <div className="card-soft mt-4 p-5">
      <form onSubmit={search} className="grid gap-3">
        <Label htmlFor="lookup">TIN, phone number, email, name or business name</Label>
        <div className="flex gap-2">
          <Input id="lookup" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. GM-2026-0000-0000 or your business name" autoComplete="off" />
          <Button type="submit" disabled={busy || q.trim().length < 3}><Search className="h-4 w-4" /> Find</Button>
        </div>
        <p className="text-xs text-muted-foreground">A TIN, phone number or email finds your account exactly. A name shows the closest matches with details partly hidden.</p>
      </form>
      {matches && (
        <div className="mt-5 grid gap-2" role="status" aria-live="polite">
          {matches.length === 0 && <p className="text-sm">No taxpayer matched. Check the spelling, or use the “I am not registered” tab to pay a fee.</p>}
          {matches.map((m) => (
            <button key={m.taxpayerId} type="button" onClick={() => setPicked(m)} className="flex items-center gap-3 rounded-md border p-3 text-left hover:bg-muted/50">
              {m.type === "business" ? <Building2 className="h-5 w-5 shrink-0" aria-hidden /> : <User className="h-5 w-5 shrink-0" aria-hidden />}
              <span className="min-w-0 flex-1"><span className="block font-medium">{m.name}</span><span className="block text-xs text-muted-foreground">{m.type === "business" ? "Business" : "Individual"} · {m.lga} · {m.tin}</span></span>
              <span className="text-xs text-primary">Select</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Account({ match, onBack }: { match: Match; onBack: () => void }) {
  const owed = useQuery({ queryKey: ["public-owed", match.taxpayerId], queryFn: async () => { const r = await payOutstanding(match.taxpayerId); if (!r.ok) throw new Error(r.error); return r.items; }, staleTime: 0 });
  const [method, setMethod] = useState<Method>("card"), [busy, setBusy] = useState(false);
  const [fee, setFee] = useState<{ subhead: CatSubhead | null; amountKobo: number | null }>({ subhead: null, amountKobo: null });

  const payItem = async (i: OwedItem) => { setBusy(true); go(await payExisting(match.taxpayerId, i, method), setBusy); };
  const payFee = async () => {
    if (!fee.subhead || !fee.amountKobo) return;
    setBusy(true);
    go(await payNew({ subheadId: fee.subhead.id, ...(fee.subhead.amountType === "variable" ? { amountKobo: fee.amountKobo } : {}), method, taxpayerId: match.taxpayerId }), setBusy);
  };
  const total = useMemo(() => (owed.data ?? []).reduce((s, i) => s + i.amountKobo, 0), [owed.data]);

  return (
    <div className="card-soft mt-4 p-5">
      <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1 text-sm text-primary"><ArrowLeft className="h-4 w-4" /> Search again</button>
      <p className="font-semibold">{match.name}</p>
      <p className="text-xs text-muted-foreground">{match.type === "business" ? "Business" : "Individual"} · {match.lga} · {match.tin}</p>
      <div className="mt-4"><MethodSelect value={method} onChange={setMethod} /></div>

      <h2 className="mt-6 text-sm font-semibold">Outstanding bills</h2>
      {owed.isLoading && <p className="mt-2 text-sm text-muted-foreground">Loading…</p>}
      {owed.isError && <p className="mt-2 text-sm">We could not load this account. Try again.</p>}
      {owed.data && owed.data.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Nothing is outstanding. You can pay another fee below.</p>}
      <ul className="mt-2 divide-y">
        {owed.data?.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1"><p className="text-sm font-medium">{i.description}</p><p className="text-xs text-muted-foreground">{i.reference}{i.dueDate ? ` · due ${i.dueDate}` : ""}</p></div>
            <span className="text-sm font-semibold">{formatKobo(i.amountKobo)}</span>
            <Button size="sm" disabled={busy} onClick={() => void payItem(i)}>Pay</Button>
          </li>
        ))}
      </ul>
      {owed.data && owed.data.length > 1 && <p className="mt-1 text-xs text-muted-foreground">Total outstanding {formatKobo(total)}. Each bill is paid separately.</p>}

      <h2 className="mt-8 text-sm font-semibold">Pay another fee</h2>
      <div className="mt-3"><FeePicker onChange={setFee} /></div>
      <Button className="mt-4" disabled={busy || !fee.subhead || !fee.amountKobo} onClick={() => void payFee()}>
        {fee.amountKobo ? `Pay ${formatKobo(fee.amountKobo)}` : "Pay"}
      </Button>
    </div>
  );
}

function Guest() {
  const [fee, setFee] = useState<{ subhead: CatSubhead | null; amountKobo: number | null }>({ subhead: null, amountKobo: null });
  const [payer, setPayer] = useState<Payer>({ name: "", kind: "individual", phone: "", email: "" });
  const [method, setMethod] = useState<Method>("card"), [busy, setBusy] = useState(false), [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof Payer) => (e: { target: { value: string } }) => setPayer((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!fee.subhead || !fee.amountKobo) return void toast.error("Choose what you are paying for.");
    setBusy(true);
    const r = await payNew({ subheadId: fee.subhead.id, ...(fee.subhead.amountType === "variable" ? { amountKobo: fee.amountKobo } : {}), method, payer });
    if (!r.ok && r.error === "validation") { setBusy(false); setErrors((r["fields"] as Record<string, string>) ?? {}); return void toast.error("Check the highlighted details."); }
    setErrors({});
    go(r, setBusy);
  };
  const field = (k: keyof Payer, label: string, props: Record<string, string> = {}) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`g-${k}`}>{label}</Label>
      <Input id={`g-${k}`} value={payer[k]} onChange={set(k)} aria-invalid={Boolean(errors[k])} {...props} />
      {errors[k] && <p className="text-xs text-destructive">{errors[k]}</p>}
    </div>
  );
  return (
    <form onSubmit={submit} className="card-soft mt-4 grid gap-5 p-5">
      <FeePicker onChange={setFee} />
      <div className="grid gap-4 border-t pt-5">
        <h2 className="text-sm font-semibold">Your details</h2>
        <div className="grid gap-1.5">
          <Label htmlFor="g-kind">Paying as</Label>
          <Select value={payer.kind} onValueChange={(v) => setPayer((p) => ({ ...p, kind: v as Payer["kind"] }))}>
            <SelectTrigger id="g-kind" className="sm:w-56"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="individual">Individual</SelectItem><SelectItem value="business">Business</SelectItem></SelectContent>
          </Select>
        </div>
        {field("name", payer.kind === "business" ? "Business name" : "Full name", { autoComplete: "name" })}
        {field("phone", "Phone number", { inputMode: "tel", autoComplete: "tel", placeholder: "08031234567" })}
        {field("email", "Email address", { type: "email", autoComplete: "email" })}
        <MethodSelect value={method} onChange={setMethod} />
      </div>
      <Button type="submit" disabled={busy || !fee.subhead || !fee.amountKobo}>{fee.amountKobo ? `Proceed to pay ${formatKobo(fee.amountKobo)}` : "Proceed to pay"}</Button>
      <p className="text-xs text-muted-foreground">You will get a receipt after paying. Register for a TIN any time to keep all your payments in one place.</p>
    </form>
  );
}
