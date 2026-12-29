"use client";

import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import styles from "./parts.module.css";

export type ButtonKind = "main" | "plain" | "stop-main" | "stop-plain";

type SharedProps = {
  kind: ButtonKind;
  children: ReactNode;
  busyLabel?: ReactNode;
  reason?: ReactNode;
};
type NativeProps = SharedProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "disabled"> & { href?: never };
type LinkProps = SharedProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "href"> & { href: string };

/** One V5 button; the caller supplies the action and any reason beneath it. */
export function Button(props: NativeProps | LinkProps) {
  const { kind, children, busyLabel, reason, className, ...rest } = props;
  const busy = busyLabel != null;
  const cls = [styles.button, styles[kind], className].filter(Boolean).join(" ");
  const label = busy ? busyLabel : children;
  let control: ReactNode;
  if ("href" in rest && rest.href !== undefined) {
    const { href, onClick, ...attributes } = rest as Omit<LinkProps, keyof SharedProps>;
    control = <Link {...attributes} href={href} className={cls} data-v5-button={kind}
      aria-busy={busy || undefined} aria-disabled={busy || attributes["aria-disabled"]}
      onClick={event => { if (busy) event.preventDefault(); else onClick?.(event); }}>{label}</Link>;
  } else {
    const { type = "button", onClick, ...attributes } = rest as Omit<NativeProps, keyof SharedProps>;
    control = <button {...attributes} type={type} className={cls} data-v5-button={kind}
      aria-busy={busy || undefined} aria-disabled={busy || attributes["aria-disabled"]}
      onClick={event => { if (busy) event.preventDefault(); else onClick?.(event); }}>{label}</button>;
  }
  return reason == null ? control : (
    <div className={styles.buttonWithReason}>
      {control}
      <p className={kind.startsWith("stop-") ? `${styles.reason} ${styles.reasonStop}` : styles.reason}>{reason}</p>
    </div>
  );
}
