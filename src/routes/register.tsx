import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Building2, Check, User } from "lucide-react";
import { toast } from "sonner";
import { PublicLayout } from "@/layouts/PublicLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput, PasswordMatchHint } from "@/components/PasswordInput";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { EncryptedBadge, WhyTip } from "@/components/shared";
import { GOMBE_LGAS } from "@/features/reference";
import { registerTaxpayer, registrationMessage, resendRegistrationOtp, useDataCatalog, useNoticeVersion, verifyRegistrationOtp, whyText } from "@/features/registration";
import { signInWithPassword } from "@/lib/auth-actions";
import { isDemoMode } from "@/lib/supabase";
import { validateRegistration, type RegistrationInput } from "../../supabase/functions/_shared/registration.ts";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Register for a Gombe TIN — GIRS e-Tax" },
      { name: "description", content: "Register as an individual or business taxpayer in Gombe State." },
      { property: "og:title", content: "Register — GIRS e-Tax" },
      { property: "og:description", content: "Get your Gombe State TIN online in minutes." },
    ],
  }),
  component: Register,
});

const STEPS = ["Basic info", "Identity", "Address", "Consent", "Verify"];
// `purpose` is the consent_purposes key stored with the privacy notice version (PR-08).
const CONSENTS = [
  { id: "c1", purpose: "identity_processing", label: "I consent to GIRS processing my identity data (NIN/BVN/CAC) to verify me and generate my TIN.", required: true },
  { id: "c2", purpose: "privacy_notice_ack", label: "I have read and understood the Privacy Notice.", required: true, link: true },
  { id: "c3", purpose: "reminders", label: "Send me SMS and email reminders about tax deadlines. (optional)" },
  { id: "c4", purpose: "research", label: "Use my anonymised data for revenue research and statistics. (optional)" },
];

function Field({ id, label, why, error, children }: { id: string; label: string; why?: string; error?: string | undefined; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2"><Label htmlFor={id}>{label}</Label>{why && <WhyTip text={why} />}</div>
      {children}
      {error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

const EMPTY = { firstName: "", lastName: "", businessName: "", phone: "", email: "", password: "", confirm: "", nin: "", bvn: "", dob: "", cac: "", address: "", town: "", lga: "" };
// Which validated fields belong to which step, so errors show where the user is.
const STEP_FIELDS: string[][] = [
  ["kind", "firstName", "lastName", "businessName", "phone", "email", "password", "confirm"],
  ["nin", "bvn", "dob", "cac"],
  ["address", "town", "lga"],
];

function Register() {
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<"individual" | "business">("individual");
  const [consent, setConsent] = useState<Record<string, boolean>>({});
  const [otp, setOtp] = useState("");
  const [f, setF] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("080****5612");
  const [devCode, setDevCode] = useState<string | undefined>();
  const { data: noticeVersion } = useNoticeVersion();
  const { data: catalog } = useDataCatalog();
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const err = (k: string) => errors[k];
  const why = (col: string, fallback: string) => whyText(catalog?.[col], fallback);
  const requiredOk = CONSENTS.filter((c) => c.required).every((c) => consent[c.id]);

  const payload = (): unknown => ({
    kind,
    ...(kind === "individual" ? { firstName: f.firstName, lastName: f.lastName, dob: f.dob } : { businessName: f.businessName, cac: f.cac }),
    phone: f.phone, email: f.email, password: f.password, nin: f.nin, bvn: f.bvn,
    address: f.address, town: f.town, lga: f.lga,
    consents: Object.fromEntries(CONSENTS.map((c) => [c.purpose, !!consent[c.id]])),
    noticeVersion: noticeVersion ?? "",
  });

  // Same validator the server runs; the server still re-checks everything.
  const validateStep = (s: number) => {
    if (isDemoMode) return true;
    const result = validateRegistration(payload());
    const fields: Record<string, string> = result.ok ? {} : { ...result.fields };
    if (s === 0 && f.password !== f.confirm) fields["confirm"] = "Passwords do not match";
    const mine = Object.fromEntries(Object.entries(fields).filter(([k]) => STEP_FIELDS[s]?.includes(k)));
    setErrors(mine);
    return Object.keys(mine).length === 0;
  };

  const next = async () => {
    if (!validateStep(step)) return;
    if (step === 3 && !requiredOk) { toast.error("Please accept the required consents to continue"); return; }
    if (step === 3) {
      if (isDemoMode) { toast.success("OTP sent to 080****5612"); setStep(4); return; }
      setBusy(true);
      const r = await registerTaxpayer(payload() as RegistrationInput);
      setBusy(false);
      if (!r.ok) {
        if (r.error === "validation" && r.fields) { setErrors(r.fields); toast.error("Please review the highlighted fields"); }
        else toast.error(registrationMessage(r.error));
        return;
      }
      setSentTo(r.otp.sentTo); setDevCode(r.devCode); setOtp("");
      toast.success(`OTP sent to ${r.otp.sentTo}`);
    }
    setStep((s) => s + 1);
  };

  const verify = async () => {
    if (otp.length < 6) { toast.error("Enter the 6-digit code"); return; }
    if (isDemoMode) { toast.success("Account verified! Your TIN is GM-2026-0412-7781"); void nav({ to: "/portal" }); return; }
    setBusy(true);
    const r = await verifyRegistrationOtp(f.email.trim().toLowerCase(), otp);
    if (!r.ok) {
      setBusy(false);
      toast.error(registrationMessage(r.error), r.attemptsLeft !== undefined ? { description: `${r.attemptsLeft} attempts left` } : {});
      return;
    }
    toast.success(`Account verified! Your TIN is ${r.tin}`);
    const signIn = await signInWithPassword(f.email.trim().toLowerCase(), f.password);
    setBusy(false);
    void nav({ to: signIn.ok ? "/portal" : "/login", search: {} });
  };

  const resend = async () => {
    if (isDemoMode) { toast("New code sent"); return; }
    const r = await resendRegistrationOtp(f.email.trim().toLowerCase());
    if (!r.ok) { toast.error(registrationMessage(r.error)); return; }
    if (r.devCode) setDevCode(r.devCode);
    toast("New code sent");
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-4 py-12">
        <h1 className="font-display text-[32px] leading-tight">Create your taxpayer account</h1>
        <p className="mt-2 text-sm text-muted-foreground">We only ask for what is legally required. <EncryptedBadge /></p>

        <ol className="mt-8 flex items-center gap-2" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 flex-col items-center gap-1.5">
              <span className={cn("grid h-8 w-8 place-items-center rounded-full border text-xs font-semibold", i < step ? "border-primary bg-primary text-primary-foreground" : i === step ? "border-primary text-primary" : "text-muted-foreground")} aria-current={i === step ? "step" : undefined}>
                {i < step ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span className="hidden text-xs text-muted-foreground sm:block">{s}</span>
            </li>
          ))}
        </ol>

        <form className="mt-8 card-soft space-y-5 p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); if (busy) return; if (step < 4) void next(); else void verify(); }} noValidate>
          {step === 0 && (
            <>
              <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Account type">
                {([["individual", User, "Individual"], ["business", Building2, "Business"]] as const).map(([k, Icon, l]) => (
                  <button type="button" role="radio" aria-checked={kind === k} key={k} onClick={() => setKind(k)} className={cn("flex items-center gap-3 rounded-md border p-4 text-left", kind === k && "border-primary bg-accent")}>
                    <Icon className="h-5 w-5 text-primary" /><span className="font-medium">{l}</span>
                  </button>
                ))}
              </div>
              {kind === "individual" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="fn" label="First name" error={err("firstName")}><Input id="fn" placeholder="Aisha" autoComplete="given-name" value={f.firstName} onChange={set("firstName")} aria-invalid={!!err("firstName")} /></Field>
                  <Field id="ln" label="Surname" error={err("lastName")}><Input id="ln" placeholder="Abubakar" autoComplete="family-name" value={f.lastName} onChange={set("lastName")} aria-invalid={!!err("lastName")} /></Field>
                </div>
              ) : (
                <Field id="bn" label="Registered business name" error={err("businessName")}><Input id="bn" placeholder="Tangale Agro Ventures Ltd" value={f.businessName} onChange={set("businessName")} aria-invalid={!!err("businessName")} /></Field>
              )}
              <Field id="ph" label="Phone number" why={why("phone_enc", "Used to send your one-time verification code and, only if you opt in, deadline reminders.")} error={err("phone")}><Input id="ph" type="tel" placeholder="080..." autoComplete="tel" value={f.phone} onChange={set("phone")} aria-invalid={!!err("phone")} /></Field>
              <Field id="em" label="Email address" why={why("email_enc", "Used to deliver receipts and assessment notices.")} error={err("email")}><Input id="em" type="email" placeholder="you@example.com" autoComplete="email" value={f.email} onChange={set("email")} aria-invalid={!!err("email")} /></Field>
              <Field id="pw" label="Create a password" why="Protects your account. Stored only as a one-way hash by our sign-in service." error={err("password")}><PasswordInput id="pw" autoComplete="new-password" value={f.password} onChange={set("password")} aria-invalid={!!err("password")} /></Field>
              <Field id="pw2" label="Confirm password" error={f.confirm ? undefined : err("confirm")}><PasswordInput id="pw2" autoComplete="new-password" value={f.confirm} onChange={set("confirm")} aria-invalid={f.confirm ? f.password !== f.confirm : !!err("confirm")} /><PasswordMatchHint password={f.password} confirm={f.confirm} /></Field>
              <p className="-mt-2 text-xs text-muted-foreground">At least 10 characters with upper case, lower case and a digit.</p>
            </>
          )}
          {step === 1 && (kind === "individual" ? (
            <>
              <Field id="nin" label="National Identification Number (NIN)" why={why("nin_enc", "Required by the Joint Tax Board to uniquely identify you and prevent duplicate TINs. Encrypted and masked after verification.")} error={err("nin")}><Input id="nin" inputMode="numeric" maxLength={11} placeholder="11 digits" value={f.nin} onChange={set("nin")} aria-invalid={!!err("nin")} /></Field>
              <Field id="bvn" label="BVN (optional)" why={why("bvn_enc", "Optional. Speeds up matching of bank-transfer payments to your account.")} error={err("bvn")}><Input id="bvn" inputMode="numeric" maxLength={11} value={f.bvn} onChange={set("bvn")} aria-invalid={!!err("bvn")} /></Field>
              <Field id="dob" label="Date of birth" why={why("dob_enc", "Used only to match your NIN record with NIMC.")} error={err("dob")}><Input id="dob" type="date" value={f.dob} onChange={set("dob")} aria-invalid={!!err("dob")} /></Field>
            </>
          ) : (
            <>
              <Field id="cac" label="CAC registration number" why={why("rc_enc", "Confirms your business is legally registered and links it to a single TIN.")} error={err("cac")}><Input id="cac" placeholder="RC-1234567" value={f.cac} onChange={set("cac")} aria-invalid={!!err("cac")} /></Field>
              <Field id="dir" label="Principal officer's NIN" why={why("nin_enc", "Required to identify the person responsible for the business's tax obligations.")} error={err("nin")}><Input id="dir" inputMode="numeric" maxLength={11} value={f.nin} onChange={set("nin")} aria-invalid={!!err("nin")} /></Field>
            </>
          ))}
          {step === 2 && (
            <>
              <Field id="addr" label="Street address" why={why("address_enc", "Determines your tax office and where official notices are served.")} error={err("address")}><Input id="addr" placeholder="No. 14 Bauchi Road" autoComplete="street-address" value={f.address} onChange={set("address")} aria-invalid={!!err("address")} /></Field>
              <Field id="lga" label="Local Government Area" error={err("lga")}>
                <Select value={f.lga} onValueChange={(v) => setF((p) => ({ ...p, lga: v }))}><SelectTrigger id="lga"><SelectValue placeholder="Select LGA" /></SelectTrigger><SelectContent>{GOMBE_LGAS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent></Select>
              </Field>
              <Field id="town" label="Town / Ward" error={err("town")}><Input id="town" value={f.town} onChange={set("town")} /></Field>
            </>
          )}
          {step === 3 && (
            <fieldset className="space-y-4">
              <legend className="mb-2 text-sm text-muted-foreground">Please review each item. Optional items are off by default and can be changed anytime in your Privacy Center.</legend>
              {CONSENTS.map((c) => (
                <div key={c.id} className="flex items-start gap-3 rounded-md border p-4">
                  <Checkbox id={c.id} checked={!!consent[c.id]} onCheckedChange={(v) => setConsent({ ...consent, [c.id]: !!v })} className="mt-0.5" />
                  <Label htmlFor={c.id} className="text-sm font-normal leading-relaxed">
                    {c.label} {c.required && <span className="text-destructive">*</span>}
                    {c.link && <> — <Link to="/privacy" target="_blank" className="text-primary underline">Privacy Notice</Link></>}
                  </Label>
                </div>
              ))}
            </fieldset>
          )}
          {step === 4 && (
            <div className="flex flex-col items-center py-4 text-center">
              <h2 className="text-lg font-semibold">Enter verification code</h2>
              <p className="mt-1 text-sm text-muted-foreground">We sent a 6-digit code to {sentTo}</p>
              {devCode && <p role="status" className="mt-3 rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">Demo mode: SMS delivery is simulated. Your code is <span className="font-mono font-semibold">{devCode}</span></p>}
              <div className="mt-6"><InputOTP maxLength={6} value={otp} onChange={setOtp} aria-label="One-time code"><InputOTPGroup>{[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} />)}</InputOTPGroup></InputOTP></div>
              <button type="button" className="mt-4 text-sm text-primary hover:underline" onClick={() => void resend()}>Resend code</button>
            </div>
          )}
          <div className="flex justify-between border-t pt-5">
            <Button type="button" variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Back</Button>
            <Button type="submit" disabled={busy || (!isDemoMode && step === 3 && !noticeVersion)}>{busy ? "Please wait…" : step === 4 ? "Verify & create account" : step === 3 ? "Send OTP" : "Continue"}</Button>
          </div>
        </form>
      </div>
    </PublicLayout>
  );
}
