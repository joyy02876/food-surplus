import Link from "next/link";
import type { ReactNode } from "react";
import type { Tone } from "@/lib/status";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export const cardClass = "rounded-2xl border border-line bg-paper shadow-card";

const toneClasses: Record<Tone, string> = {
  navy: "border-navy-700/20 bg-navy-50 text-navy-800",
  forest: "border-forest-800/15 bg-forest-800/10 text-forest-800",
  sage: "border-sage-200 bg-sage-100 text-forest-800",
  amber: "border-amber-warn/20 bg-amber-soft text-amber-warn",
  danger: "border-danger/20 bg-danger-soft text-danger",
  ok: "border-[#c7d9ca] bg-[#e7efe6] text-[#2e6a4e]",
  muted: "border-line bg-ivory text-muted",
  outline: "border-line-strong bg-transparent text-ink-soft",
};

export function Badge({
  tone = "sage",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-5",
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">{children}</p>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  hint,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("max-w-2xl", className)}>
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <h2 className="mt-2 font-display text-2xl font-medium leading-tight tracking-[-0.01em] text-ink sm:text-3xl">
        {title}
      </h2>
      {hint ? <p className="mt-2 text-sm leading-relaxed text-ink-soft">{hint}</p> : null}
    </div>
  );
}

export function Card({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div id={id} className={cx(cardClass, className)}>
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
  badge,
  className,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  badge?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx(cardClass, "p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{label}</p>
        {badge}
      </div>
      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span className="font-display text-[28px] font-medium leading-none tracking-[-0.01em] text-ink">
          {value}
        </span>
        {unit ? <span className="text-sm text-muted">{unit}</span> : null}
      </div>
      {hint ? <div className="mt-2 text-xs leading-relaxed text-muted">{hint}</div> : null}
    </div>
  );
}

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export function buttonClass(
  variant: ButtonVariant = "primary",
  size: "sm" | "md" = "md",
): string {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-600";
  const sizes = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2 text-sm",
  };
  const variants: Record<ButtonVariant, string> = {
    primary: "bg-navy-800 text-ivory hover:bg-navy-700",
    secondary: "border border-line-strong bg-paper text-ink hover:border-navy-600/40 hover:bg-navy-50",
    ghost: "text-ink-soft hover:bg-sage-100 hover:text-navy-800",
    danger: "border border-danger/25 bg-danger-soft text-danger hover:bg-danger/10",
  };
  return cx(base, sizes[size], variants[variant]);
}

export function ButtonLink({
  href,
  children,
  variant = "primary",
  size = "md",
  className,
}: {
  href: string;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <Link href={href} className={cx(buttonClass(variant, size), className)}>
      {children}
    </Link>
  );
}

export const inputClass =
  "w-full rounded-xl border border-line-strong bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-forest-600 focus:outline-none focus:ring-2 focus:ring-forest-600/15";

export const labelClass =
  "mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-muted";

export function Meter({
  value,
  tone = "forest",
  className,
}: {
  value: number;
  tone?: "forest" | "amber" | "sage";
  className?: string;
}) {
  const palette = {
    forest: "bg-forest-600",
    amber: "bg-amber-warn",
    sage: "bg-sage-300",
  };
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-sage-100", className)}>
      <div
        className={cx("h-full rounded-full", palette[tone])}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function DemoNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cx("text-[11px] leading-relaxed text-muted", className)}>
      <span className="mr-1 inline-block rounded border border-line bg-ivory px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
        Demo
      </span>
      {children}
    </p>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cx("h-px w-full bg-line", className)} />;
}
