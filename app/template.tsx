// Warm boards (issue 240): page transitions. Next re-mounts a template on every navigation,
// so each screen fades and rises in (240 ms); the global reduced-motion rule zeroes it.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
