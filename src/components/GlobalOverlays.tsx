import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LayoutGrid, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

export function CookieBanner() {
  const [show, setShow] = useState(false);
  const [custom, setCustom] = useState(false);
  const [prefs, setPrefs] = useState({ analytics: false, preferences: false });
  useEffect(() => { if (!localStorage.getItem("girs-cookies")) setShow(true); }, []);
  const save = (v: object, msg: string) => { localStorage.setItem("girs-cookies", JSON.stringify(v)); setShow(false); setCustom(false); toast.success(msg); };
  if (!show) return null;
  return (
    <>
      <div role="dialog" aria-label="Cookie consent" className="rule-brass fixed inset-x-0 bottom-0 z-50 border-t bg-card">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 py-4 sm:px-6 md:flex-row md:items-center">
          <div className="flex-1 text-sm">
            <p className="font-semibold">Cookies on GIRS e-Tax</p>
            <p className="mt-0.5 text-muted-foreground">
              We use strictly necessary cookies to keep you signed in securely. With your consent, we also use analytics cookies to improve GIRS e-Tax. See our <Link to="/privacy" className="text-primary underline">Privacy Notice</Link>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => setCustom(true)}>Customize</Button>
            <Button size="sm" variant="outline" onClick={() => save({ analytics: false, preferences: false }, "Only necessary cookies enabled")}>Accept necessary only</Button>
            <Button size="sm" onClick={() => save({ analytics: true, preferences: true }, "All cookies accepted")}>Accept all</Button>
          </div>
        </div>
      </div>
      <Dialog open={custom} onOpenChange={setCustom}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cookie preferences</DialogTitle><DialogDescription>Choose which optional cookies we may set.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="flex items-center justify-between"><Label>Strictly necessary <span className="block text-xs font-normal text-muted-foreground">Session & security. Always on.</span></Label><Switch checked disabled /></div>
            <div className="flex items-center justify-between"><Label htmlFor="ck-a">Analytics <span className="block text-xs font-normal text-muted-foreground">Anonymous usage statistics.</span></Label><Switch id="ck-a" checked={prefs.analytics} onCheckedChange={(v) => setPrefs({ ...prefs, analytics: v })} /></div>
            <div className="flex items-center justify-between"><Label htmlFor="ck-p">Preferences <span className="block text-xs font-normal text-muted-foreground">Remember language and theme.</span></Label><Switch id="ck-p" checked={prefs.preferences} onCheckedChange={(v) => setPrefs({ ...prefs, preferences: v })} /></div>
          </div>
          <DialogFooter><Button onClick={() => save(prefs, "Cookie preferences saved")}>Save preferences</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DemoSwitcher() {
  const [open, setOpen] = useState(false);
  return (
    <div className="fixed bottom-4 right-4 z-40">
      {open && (
        <div className="mb-2 w-56 card-soft p-2">
          <div className="flex items-center justify-between px-2 py-1 text-xs font-semibold uppercase text-muted-foreground">Demo navigator <button onClick={() => setOpen(false)} aria-label="Close"><X className="h-3.5 w-3.5" /></button></div>
          {([["/", "Public site"], ["/portal", "Taxpayer portal"], ["/staff", "Staff portal"]] as const).map(([to, l]) => (
            <Link key={to} to={to} onClick={() => setOpen(false)} className="block rounded-[3px] px-3 py-2 text-sm hover:bg-muted">{l}</Link>
          ))}
        </div>
      )}
      <Button onClick={() => setOpen(!open)} className="bg-navy text-navy-foreground shadow-sm hover:bg-navy/90" aria-expanded={open}>
        <LayoutGrid className="h-4 w-4" /> Demo
      </Button>
    </div>
  );
}
