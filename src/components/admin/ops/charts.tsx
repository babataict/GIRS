import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatKobo } from "@/lib/format";
import { PALETTE, shortNaira } from "./chart-utils";

const tip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 4, fontSize: 12 };

/** Share of a total as a donut with a legend. `kobo` values in, money out. */
export function Donut({ data, height = 220 }: { data: { label: string; kobo: number }[]; height?: number }) {
  const total = data.reduce((a, d) => a + d.kobo, 0);
  if (total === 0) return <p className="py-10 text-center text-sm text-muted-foreground">No collections yet.</p>;
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <div className="w-full sm:w-1/2">
        <ResponsiveContainer width="100%" height={height}>
          <PieChart>
            <Pie data={data.map((d) => ({ name: d.label, value: d.kobo / 100 }))} dataKey="value" innerRadius="58%" outerRadius="88%" paddingAngle={2} stroke="var(--card)">
              {data.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
            </Pie>
            <Tooltip formatter={(v: number) => formatKobo(Math.round(v * 100))} contentStyle={tip} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-1.5 text-sm sm:w-1/2">
        {data.slice(0, 7).map((d, i) => (
          <li key={d.label} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="truncate" title={d.label}>{d.label}</span></span>
            <span className="num shrink-0 text-muted-foreground">{Math.round((d.kobo / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Collections over time as a filled line. */
export function Trend({ data, height = 260 }: { data: { label: string; naira: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data}>
        <defs><linearGradient id="trend" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} /></linearGradient></defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={11} interval="preserveStartEnd" />
        <YAxis stroke="var(--muted-foreground)" fontSize={11} tickFormatter={shortNaira} width={56} />
        <Tooltip formatter={(v: number) => formatKobo(Math.round(v * 100))} contentStyle={tip} />
        <Area type="monotone" dataKey="naira" name="Collected" stroke="var(--primary)" strokeWidth={2} fill="url(#trend)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function Columns({ data, height = 260 }: { data: { label: string; naira: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={11} interval="preserveStartEnd" />
        <YAxis stroke="var(--muted-foreground)" fontSize={11} tickFormatter={shortNaira} width={56} />
        <Tooltip formatter={(v: number) => formatKobo(Math.round(v * 100))} contentStyle={tip} />
        <Bar dataKey="naira" name="Collected" fill="var(--primary)" radius={[2, 2, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Horizontal ranking bars (top MDAs, top payers). */
export function Ranking({ data, height }: { data: { label: string; naira: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height ?? Math.max(120, data.length * 40)}>
      <BarChart data={data} layout="vertical" margin={{ left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
        <XAxis type="number" stroke="var(--muted-foreground)" fontSize={11} tickFormatter={shortNaira} />
        <YAxis type="category" dataKey="label" stroke="var(--muted-foreground)" fontSize={11} width={140} tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)} />
        <Tooltip formatter={(v: number) => formatKobo(Math.round(v * 100))} contentStyle={tip} />
        <Bar dataKey="naira" name="Collected" fill="var(--chart-2)" radius={[0, 2, 2, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}
