import { Link } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronDown, Lock } from "lucide-react";
import { Logo } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/lib/auth-context";
import { homePathFor } from "@/lib/roles";

const NAV = [
  { to: "/", hash: "services", label: "Services" },
  { to: "/", hash: "tax-types", label: "Tax types" },
  { to: "/", hash: "deadlines", label: "Deadlines" },
  { to: "/privacy", label: "Privacy Notice" },
] as const;

/** "Self service" header menu: opens on hover or click. */
function SelfServiceMenu() {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 150); };
  return (
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger onPointerEnter={show} onPointerLeave={hide} className="flex items-center gap-1 border-b-2 border-transparent text-foreground/75 hover:border-primary hover:text-foreground data-[state=open]:border-primary data-[state=open]:text-foreground">
        Self service <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onPointerEnter={show} onPointerLeave={hide}>
        <DropdownMenuItem asChild><Link to="/pay">Pay a tax</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/verify">Verify a receipt</Link></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const signedIn = !auth.demo && auth.status === "authenticated";
  return (
    <div className="flex min-h-screen flex-col">
      <div className="bg-navy text-navy-foreground">
        <div className="mx-auto flex h-8 max-w-[1240px] items-center justify-between gap-4 px-4 text-[11.5px] sm:px-6">
          <p className="truncate text-navy-foreground/80">The online tax service of the Gombe State Internal Revenue Service</p>
          <p className="hidden items-center gap-1.5 text-navy-foreground/80 sm:flex"><Lock className="h-3 w-3" aria-hidden /> Protected under the NDPA 2023</p>
        </div>
      </div>
      <header className="sticky top-0 z-30 border-b bg-card">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-8 px-4 sm:px-6">
          <Link to="/"><Logo /><span className="sr-only"> home</span></Link>
          <nav className="hidden h-full items-stretch gap-6 text-sm md:flex" aria-label="Main">
            <SelfServiceMenu />
            {NAV.map((n) => (
              <Link key={n.label} to={n.to} {...("hash" in n ? { hash: n.hash } : {})} className="flex items-center border-b-2 border-transparent text-foreground/75 hover:border-primary hover:text-foreground">{n.label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            {signedIn ? (
              <Button asChild size="sm"><Link to={homePathFor(auth.role)}>Go to dashboard <ArrowRight className="h-3.5 w-3.5" /></Link></Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm"><Link to="/login">Sign in</Link></Button>
                <Button asChild size="sm"><Link to="/register">Register</Link></Button>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="rule-brass bg-navy text-navy-foreground">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-4 py-14 sm:px-6 md:grid-cols-12">
          <div className="md:col-span-5">
            <Logo light />
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-navy-foreground/70">Registration, filing, payment and tax clearance for individuals and businesses in Gombe State. Personal data is processed under the Nigeria Data Protection Act 2023.</p>
          </div>
          <div className="md:col-span-2">
            <h3 className="eyebrow !text-navy-foreground/60">Services</h3>
            <ul className="mt-3 space-y-2 text-sm text-navy-foreground/80">
              <li><Link to="/register" className="hover:text-navy-foreground hover:underline">Register for a TIN</Link></li>
              <li><Link to="/login" className="hover:text-navy-foreground hover:underline">File a return</Link></li>
              <li><Link to="/login" className="hover:text-navy-foreground hover:underline">Make a payment</Link></li>
              <li><Link to="/login" className="hover:text-navy-foreground hover:underline">Tax clearance</Link></li>
              <li><Link to="/verify" className="hover:text-navy-foreground hover:underline">Verify a receipt</Link></li>
            </ul>
          </div>
          <div className="md:col-span-2">
            <h3 className="eyebrow !text-navy-foreground/60">Your data</h3>
            <ul className="mt-3 space-y-2 text-sm text-navy-foreground/80">
              <li><Link to="/privacy" className="hover:text-navy-foreground hover:underline">Privacy Notice</Link></li>
              <li><Link to="/privacy" hash="rights" className="hover:text-navy-foreground hover:underline">Your NDPA rights</Link></li>
              <li><Link to="/privacy" hash="complaint" className="hover:text-navy-foreground hover:underline">Complain to the NDPC</Link></li>
            </ul>
          </div>
          <div className="md:col-span-3">
            <h3 className="eyebrow !text-navy-foreground/60">Data Protection Officer</h3>
            <address className="mt-3 space-y-1 text-sm not-italic text-navy-foreground/80">
              <p>dpo@girs.gm.gov.ng</p>
              <p>0800-GIRS-DPO</p>
              <p>GIRS Headquarters, Commissioner's Road, Gombe</p>
            </address>
          </div>
        </div>
        <div className="border-t border-navy-foreground/10">
          <div className="mx-auto flex max-w-[1240px] flex-wrap justify-between gap-2 px-4 py-4 text-xs text-navy-foreground/60 sm:px-6">
            <p>© 2026 Gombe State Internal Revenue Service</p>
            <p>Capstone prototype · synthetic data only</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
