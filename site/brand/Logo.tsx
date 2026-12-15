import { SITE } from "../site.ts";

/** Inline so opening a panel or switching breakpoints needs no extra request. */
function Compass({ size, className }: { size?: number; className: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <rect width="64" height="64" rx="17" fill="#073D48" />
      <g transform="rotate(12 32 32)">
        <path fill="#74F3D3" d="M32 5C34 22 39 28 57 32L38 34 32 48 26 34 7 32C24 28 30 22 32 5Z" />
        <path fill="#F2FFFC" d="M32 59C30 42 25 36 7 32L25 30 32 15 39 30 57 32C40 36 34 42 32 59Z" />
        <path fill="#073D48" d="M32 24 38 32 32 40 26 32Z" />
      </g>
      <circle cx="48" cy="14" r="3" fill="#74F3D3" />
    </svg>
  );
}

export function Wordmark({ size = 24, className = "", title = SITE.name }: { size?: number; className?: string; title?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap font-bold leading-none tracking-[-0.025em] ${className}`} style={{ fontSize: Math.round(size * 0.92) }} aria-label={title} role="img">
      <Compass size={Math.round(size * 1.22)} className="mr-[0.34em] shrink-0" />
      <span aria-hidden="true">{SITE.name}</span>
    </span>
  );
}

/** The app mark stays still. A loading ring rotates around the star. */
export function RingMark({ className = "", spinning = false }: { className?: string; spinning?: boolean }) {
  if (!spinning) return <Compass className={className} />;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <g style={{ transformOrigin: "12px 12px", animation: "spin-slow 1.1s linear infinite" }}>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="42 15" />
      </g>
      <path d="M12 6Q12.5 11.5 18 12Q12.5 12.5 12 18Q11.5 12.5 6 12Q11.5 11.5 12 6" fill="currentColor" />
    </svg>
  );
}
