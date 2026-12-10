import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout } from "@/layouts/PublicLayout";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Notice — GIRS e-Tax" },
      { name: "description", content: "How Gombe State IRS collects, uses and protects your personal data under the Nigeria Data Protection Act 2023." },
      { property: "og:title", content: "Privacy Notice — GIRS e-Tax" },
      { property: "og:description", content: "Your rights and our obligations under NDPA 2023." },
    ],
  }),
  component: Privacy,
});

const sections: { id: string; title: string; body: React.ReactNode }[] = [
  { id: "collect", title: "1. Data we collect", body: <ul className="list-disc space-y-1 pl-5"><li>Identity: full name, date of birth, NIN, BVN or CAC registration number.</li><li>Contact: phone, email, residential/business address and LGA.</li><li>Financial: income declarations, returns, assessments and payment references (we never store card numbers).</li><li>Technical: IP address, device and session logs for security.</li></ul> },
  { id: "basis", title: "2. Lawful basis for processing", body: <p>We process data under Section 25 of the NDPA 2023 on the basis of <b>legal obligation</b> (Personal Income Tax Act, Gombe State Revenue Law), <b>public interest/task</b>, and — for optional services such as reminders — your <b>consent</b>.</p> },
  { id: "purpose", title: "3. Purpose", body: <p>To register taxpayers, issue TINs, assess and collect taxes, issue Tax Clearance Certificates, prevent fraud, and communicate with you about your obligations.</p> },
  { id: "retention", title: "4. Retention period", body: <p>Tax records are kept for 6 years after your last activity, as required by tax law. Support tickets are kept for 2 years and analytics cookies for 13 months. Data is then securely deleted or anonymised.</p> },
  { id: "rights", title: "5. Your rights under NDPA 2023", body: <ul className="list-disc space-y-1 pl-5"><li>Right to be informed and to access your data</li><li>Right to rectification of inaccurate data</li><li>Right to erasure (where not required by law)</li><li>Right to restrict or object to processing</li><li>Right to data portability</li><li>Right to withdraw consent at any time</li><li>Rights related to automated decision-making</li></ul> },
  { id: "sharing", title: "6. Data sharing", body: <p>We share data only where necessary: the Joint Tax Board and FIRS (legal obligation), NIMC for identity verification, licensed payment processors, and courts when lawfully required. We never sell your data.</p> },
  { id: "transfer", title: "7. Cross-border transfer", body: <p>Data is hosted in Nigeria. Encrypted backups may be stored with providers in jurisdictions assessed as adequate by the NDPC, under standard contractual clauses.</p> },
  { id: "dpo", title: "8. Contact our Data Protection Officer", body: <p>Dr. Rakiya Mohammed, DPO — dpo@girs.gm.gov.ng · 0800-GIRS-DPO · GIRS HQ, Commissioner's Road, Gombe. We respond within 30 days.</p> },
  { id: "complaint", title: "9. How to complain to the NDPC", body: <p>If you are not satisfied with our response, you may lodge a complaint with the Nigeria Data Protection Commission at ndpc.gov.ng or info@ndpc.gov.ng.</p> },
];

function Privacy() {
  return (
    <PublicLayout>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">
          <nav className="sticky top-24 space-y-1 text-sm" aria-label="Sections">
            {sections.map((s) => <a key={s.id} href={`#${s.id}`} className="block rounded-lg px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">{s.title}</a>)}
          </nav>
        </aside>
        <article>
          <p className="text-sm font-medium text-primary">Last updated: 1 October 2026</p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight">Privacy Notice</h1>
          <p className="mt-4 text-muted-foreground">Gombe State Internal Revenue Service (GIRS) is the data controller for personal data processed through GIRS e-Tax.</p>
          <div className="mt-10 space-y-6">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="card-soft scroll-mt-24 p-6">
                <h2 className="text-lg font-semibold">{s.title}</h2>
                <div className="mt-3 text-sm leading-relaxed text-muted-foreground">{s.body}</div>
              </section>
            ))}
          </div>
        </article>
      </div>
    </PublicLayout>
  );
}
