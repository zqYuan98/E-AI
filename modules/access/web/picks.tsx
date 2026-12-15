import type { ReactNode } from "react";

export function Picks<T extends string | number>({ values, selected, onChange, label = String }: {
  values: readonly T[]; selected: readonly T[]; onChange: (v: T[]) => void; label?: (v: T) => ReactNode;
}) {
  return <div className="flex flex-wrap gap-2">{values.map(value => {
    const on = selected.includes(value);
    return <button key={value} type="button" aria-pressed={on}
      onClick={() => onChange(on ? selected.filter(v => v !== value) : [...selected, value])}
      className={"press min-h-9 touch:min-h-11 rounded-control border px-3 py-1.5 text-ui-label transition-colors " + (on
        ? "border-accent/40 bg-accent-soft font-semibold text-accent" : "border-line bg-surface text-ink-2 hover:border-accent")}>
      {on && <span aria-hidden="true" className="mr-1">✓</span>}{label(value)}
    </button>;
  })}</div>;
}

export function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return <label className="flex min-h-9 touch:min-h-11 cursor-pointer items-center gap-2 text-ui-label-lg text-ink-2">
    <input type="checkbox" className="size-4 shrink-0 accent-accent" checked={on} onChange={e => onChange(e.currentTarget.checked)} />{children}
  </label>;
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <fieldset className="min-w-0">
    <legend className="mb-2 text-ui-body-sm font-semibold text-ink">{title}</legend>
    {children}
    {hint && <p className="mt-1.5 text-ui-caption-lg leading-relaxed text-ink-3">{hint}</p>}
  </fieldset>;
}
