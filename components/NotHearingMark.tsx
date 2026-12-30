export function NotHearingMark({ className }: { className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      <span className="v4-mark-bang" data-mark-bang="" />
    </span>
  );
}
