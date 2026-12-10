import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, EyeOff, Lock } from "lucide-react";
import { PublicLayout } from "@/layouts/PublicLayout";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { TAX_TYPES, faqs } from "@/features/reference";
import { useAuth } from "@/lib/auth-context";
import { homePathFor } from "@/lib/roles";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "GIRS e-Tax — Pay Gombe State taxes securely" },
      { name: "description", content: "File returns, pay taxes and get your TIN online with Gombe State IRS. Your data protected under NDPA 2023." },
      { property: "og:title", content: "GIRS e-Tax — Pay Gombe State taxes securely" },
      { property: "og:description", content: "Privacy-preserving electronic tax administration for Gombe State, Nigeria." },
    ],
  }),
  component: Landing,
});

const SERVICES = [
  { n: "01", t: "Register for a Gombe TIN", d: "Verify with your NIN or CAC number and receive your Taxpayer Identification Number on screen.", to: "/register" as const },
  { n: "02", t: "File returns", d: "Direct Assessment, PAYE schedules, withholding tax and levies, with the liability worked out as you type.", to: "/login" as const },
  { n: "03", t: "Pay and get receipts", d: "Card, bank transfer or USSD through a licensed processor. Every receipt carries a verifiable QR code.", to: "/login" as const },
  { n: "04", t: "Pay tax without signing in", d: "Use your TIN, phone, email or business name, or pay any MDA fee as a guest. Receipt included.", to: "/pay" as const },
  { n: "05", t: "Tax Clearance Certificate", d: "Request a TCC once the last three years are settled. Third parties verify it online without seeing your details.", to: "/login" as const },
];

const WORKS = [
  { img: "healthcare", t: "Healthcare", d: "Clinics and hospitals across the state." },
  { img: "education", t: "Education", d: "Classrooms, e-libraries and learning tools." },
  { img: "security", t: "Security", d: "Vehicles and equipment for safer communities." },
  { img: "empowerment", t: "Empowerment", d: "Support for young people and small businesses." },
  { img: "public-buildings", t: "Public buildings", d: "Offices and facilities that serve residents." },
  { img: "community", t: "Community facilities", d: "Buildings that bring services closer to people." },
] as const;

const DATES = [
  { d: "10th", m: "of each month", t: "PAYE remittance", s: "Employers remit tax deducted from salaries for the previous month." },
  { d: "31 Jan", m: "every year", t: "Employer annual returns", s: "Annual PAYE return of employees' emoluments for the previous year." },
  { d: "31 Mar", m: "every year", t: "Self-assessment returns", s: "Individuals and the self-employed file income for the previous year." },
];

const STATEMENT = [
  ["Direct Assessment", "2025", "540,000.00", "Assessed"],
  ["Development Levy", "2026", "2,000.00", "Settled"],
  ["Business Premises Levy", "2026", "25,000.00", "Settled"],
] as const;

function Landing() {
  const auth = useAuth();
  const signedIn = !auth.demo && auth.status === "authenticated";
  return (
    <PublicLayout>
      {/* Hero */}
      <section className="border-b bg-card">
        <div className="mx-auto grid max-w-[1240px] gap-14 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:py-24">
          <div className="lg:col-span-7">
            <p className="eyebrow">Gombe State Internal Revenue Service</p>
            <h1 className="font-display mt-4 text-[40px] leading-[1.08] sm:text-[52px]">File, pay and stay compliant with your Gombe State taxes.</h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-muted-foreground">One account for registration, returns, payments and tax clearance. Your identifiers are encrypted, masked on screen, and every access by an officer is recorded for you to see.</p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              {signedIn ? (
                <Button asChild size="lg"><Link to={homePathFor(auth.role)}>Go to your dashboard <ArrowRight className="h-4 w-4" /></Link></Button>
              ) : (
                <>
                  <Button asChild size="lg"><Link to="/register">Get your TIN <ArrowRight className="h-4 w-4" /></Link></Button>
                  <Button asChild size="lg" variant="outline"><Link to="/login">Sign in to pay</Link></Button>
                </>
              )}
              <Button asChild size="lg" variant="secondary"><Link to="/pay">Pay tax without signing in</Link></Button>
            </div>
            <dl className="mt-12 grid max-w-xl grid-cols-3 divide-x border-y py-4 text-sm">
              {[["5", "tax types administered"], ["11", "local government areas"], ["30 days", "to answer a data request"]].map(([v, l]) => (
                <div key={l} className="px-4 first:pl-0"><dt className="sr-only">{l}</dt><dd><span className="num block font-display text-2xl">{v}</span><span className="text-xs text-muted-foreground">{l}</span></dd></div>
              ))}
            </dl>
          </div>

          {/* Statement of account: what a signed-in taxpayer sees */}
          <div className="lg:col-span-5">
            <figure className="card-soft rule-brass overflow-hidden" aria-label="Example statement of account">
              <div className="flex items-start justify-between border-b px-6 pb-4 pt-6">
                <div>
                  <p className="eyebrow">Statement of account</p>
                  <p className="mt-1 font-mono text-[15px] font-medium">GM-2024-0083-4471</p>
                </div>
                <p className="text-right text-xs text-muted-foreground">As at<br /><span className="num text-foreground">31 Oct 2026</span></p>
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-b px-6 py-4 text-sm">
                <div><dt className="text-xs text-muted-foreground">NIN</dt><dd className="font-mono">****-***-4821</dd></div>
                <div><dt className="text-xs text-muted-foreground">Phone</dt><dd className="font-mono">080****5612</dd></div>
              </dl>
              <table className="num w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-[0.06em] text-muted-foreground"><th className="px-6 py-2 font-semibold">Tax</th><th className="py-2 font-semibold">Period</th><th className="px-6 py-2 text-right font-semibold">Amount (₦)</th></tr></thead>
                <tbody className="[&>tr]:border-t">
                  {STATEMENT.map(([t, p, a, st]) => (
                    <tr key={t}><td className="px-6 py-2.5">{t}<span className="block text-xs text-muted-foreground">{st}</span></td><td className="py-2.5">{p}</td><td className="px-6 py-2.5 text-right">{a}</td></tr>
                  ))}
                </tbody>
                <tfoot><tr className="border-t-2 border-foreground/80 font-semibold"><td className="px-6 py-3" colSpan={2}>Outstanding</td><td className="px-6 py-3 text-right">540,000.00</td></tr></tfoot>
              </table>
              <figcaption className="flex items-center gap-2 bg-muted px-6 py-3 text-xs text-muted-foreground"><EyeOff className="h-3.5 w-3.5" aria-hidden /> Identifiers are masked by default. Illustrative figures.</figcaption>
            </figure>
          </div>
        </div>
      </section>

      {/* Key dates */}
      <section id="deadlines" className="border-b bg-muted/50">
        <div className="mx-auto grid max-w-[1240px] gap-px px-4 sm:px-6 md:grid-cols-3">
          {DATES.map((x) => (
            <div key={x.t} className="flex gap-5 py-7 md:px-6 md:first:pl-0">
              <div className="w-20 shrink-0"><p className="num font-display text-2xl leading-none">{x.d}</p><p className="mt-1 text-xs text-muted-foreground">{x.m}</p></div>
              <div><p className="font-semibold">{x.t}</p><p className="mt-1 text-sm text-muted-foreground">{x.s}</p></div>
            </div>
          ))}
        </div>
      </section>

      {/* Tax at work */}
      <section id="tax-at-work" className="mx-auto max-w-[1240px] px-4 pt-20 sm:px-6">
        <p className="eyebrow">Your tax at work</p>
        <h2 className="font-display mt-3 max-w-2xl text-[32px] leading-tight">What taxes help build in Gombe State</h2>
        <p className="mt-4 max-w-2xl text-muted-foreground">Revenue collected by GIRS pays for services residents use every day.</p>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {WORKS.map((w) => (
            <li key={w.t} className="group relative overflow-hidden rounded-[4px] border bg-card">
              <img src={`/images/${w.img}.jpg`} alt={`${w.t} in Gombe State`} width={900} height={600} loading="lazy" className="aspect-[3/2] w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy/90 via-navy/60 to-transparent px-4 pb-4 pt-12 text-navy-foreground">
                <p className="font-semibold">{w.t}</p><p className="text-xs text-navy-foreground/80">{w.d}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Services */}
      <section id="services" className="mx-auto max-w-[1240px] px-4 py-20 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="eyebrow">Services</p>
            <h2 className="font-display mt-3 text-[32px] leading-tight">What you can do online</h2>
            <p className="mt-4 text-muted-foreground">Everything below works from a phone. You will need your NIN, or your CAC number for a business.</p>
          </div>
          <ol className="divide-y border-y lg:col-span-8">
            {SERVICES.map((x) => (
              <li key={x.n}>
                <Link to={x.to} className="group grid grid-cols-[3rem_1fr_auto] items-start gap-4 py-6 hover:bg-muted/40 sm:px-2">
                  <span className="num pt-0.5 font-mono text-sm text-muted-foreground">{x.n}</span>
                  <span><span className="block text-lg font-semibold group-hover:underline">{x.t}</span><span className="mt-1 block text-sm text-muted-foreground">{x.d}</span></span>
                  <ArrowUpRight className="mt-1 h-5 w-5 text-muted-foreground transition group-hover:text-primary" aria-hidden />
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Call to action */}
      <section className="relative isolate overflow-hidden">
        <img src="/images/banner.jpg" alt="" width={1400} height={937} loading="lazy" className="absolute inset-0 -z-10 h-full w-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-navy/80" aria-hidden />
        <div className="mx-auto flex max-w-[1240px] flex-col items-start gap-6 px-4 py-20 text-navy-foreground sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl"><h2 className="font-display text-[32px] leading-tight">Pay your tax. Help build Gombe State.</h2><p className="mt-3 text-navy-foreground/85">Pay in minutes without an account, or register for a TIN to file returns and keep every receipt in one place.</p></div>
          <div className="flex flex-wrap gap-3"><Button asChild size="lg"><Link to="/pay">Pay tax now <ArrowRight className="h-4 w-4" /></Link></Button><Button asChild size="lg" variant="secondary"><Link to="/register">Get your TIN</Link></Button></div>
        </div>
      </section>

      {/* Tax types */}
      <section id="tax-types" className="border-y bg-card">
        <div className="mx-auto max-w-[1240px] px-4 py-20 sm:px-6">
          <p className="eyebrow">Reference</p>
          <h2 className="font-display mt-3 text-[32px] leading-tight">Taxes and levies we administer</h2>
          <div className="mt-10 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b-2 border-foreground/80 text-[11px] uppercase tracking-[0.06em] text-muted-foreground"><th className="py-3 pr-6 font-semibold">Tax</th><th className="py-3 font-semibold">Who it applies to</th></tr></thead>
              <tbody className="[&>tr]:border-b">
                {TAX_TYPES.map((t) => <tr key={t.id}><td className="py-4 pr-6 align-top font-semibold whitespace-nowrap">{t.name}</td><td className="py-4 text-muted-foreground">{t.desc}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Privacy */}
      <section className="mx-auto max-w-[1240px] px-4 py-20 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="eyebrow">Your personal data</p>
            <h2 className="font-display mt-3 text-[32px] leading-tight">We keep what the law requires, and show you who looks at it.</h2>
            <p className="mt-4 text-muted-foreground">The service is built to the Nigeria Data Protection Act 2023. Officers see masked values; revealing a full identifier needs a stated purpose and a case reference, and it appears in your account.</p>
            <Button asChild variant="outline" className="mt-7"><Link to="/privacy"><Lock className="h-4 w-4" /> Read the Privacy Notice</Link></Button>
          </div>
          <dl className="grid gap-x-10 sm:grid-cols-2 lg:col-span-7">
            {[
              ["Data minimisation", "Only the fields needed to administer your taxes are collected."],
              ["Purpose-logged access", "Every reveal of your full details records the role, purpose and date."],
              ["Consent you control", "Optional processing such as reminders is off until you turn it on."],
              ["Your rights in one place", "Access, correct, export, restrict or object from the Privacy Center."],
            ].map(([t, d]) => (
              <div key={t} className="border-t py-5"><dt className="font-semibold">{t}</dt><dd className="mt-1.5 text-sm text-muted-foreground">{d}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t bg-card">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-4 py-20 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-4"><p className="eyebrow">Help</p><h2 className="font-display mt-3 text-[32px] leading-tight">Common questions</h2></div>
          <Accordion type="single" collapsible className="border-t lg:col-span-8">
            {faqs.map((f, i) => (
              <AccordionItem key={i} value={`f${i}`}><AccordionTrigger className="text-left text-base">{f.q}</AccordionTrigger><AccordionContent className="text-muted-foreground">{f.a}</AccordionContent></AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>
    </PublicLayout>
  );
}
