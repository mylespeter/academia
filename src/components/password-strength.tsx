"use client";

import { cn } from "@/lib/utils";

export function PasswordStrength({ value }: { value: string }) {
  if (!value) return null;
  let s = 0;
  if (value.length >= 8) s++;
  if (value.length >= 12) s++;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) s++;
  if (/\d/.test(value)) s++;
  if (/[^A-Za-z0-9]/.test(value)) s++;
  const level = Math.min(4, s);
  const labels = ["Très faible", "Faible", "Moyen", "Bon", "Excellent"];
  const colors = ["bg-red-500", "bg-red-500", "bg-amber-500", "bg-brand-500", "bg-success-500"];
  return (
    <div className="mt-2">
      <div className="flex gap-1">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn("h-1 flex-1 rounded-full", i < level ? colors[level] : "bg-hover")} />
        ))}
      </div>
      <p className="mt-1 text-xs text-muted">{labels[level]}</p>
    </div>
  );
}
