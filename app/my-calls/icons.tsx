export function GreenWaveIcon({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
    </svg>
  );
}

export function StopGlyph() {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z" />
      <path d="M7.5 12h9" style={{ stroke: "var(--color-stop-mark)" }} strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function OkGlyph() {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}