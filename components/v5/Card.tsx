import type { HTMLAttributes } from "react";
import styles from "./parts.module.css";

export type CardTone = "plain" | "careful" | "stop";
type CardProps = HTMLAttributes<HTMLDivElement> & { tone: CardTone };

export function Card({ tone, className, children, ...attributes }: CardProps) {
  return (
    <div {...attributes} className={[styles.card, styles[`card-${tone}`], className].filter(Boolean).join(" ")}
      data-v5-card={tone}>{children}</div>
  );
}
