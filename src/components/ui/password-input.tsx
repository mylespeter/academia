"use client";

import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { withIcon?: boolean };

/** Champ mot de passe avec bouton afficher / masquer. */
export const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput({ className, withIcon = true, ...props }, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      {withIcon && <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />}
      <input
        ref={ref}
        {...props}
        type={visible ? "text" : "password"}
        className={cn(
          "h-10 w-full rounded-lg border border-line bg-surface pr-11 text-sm text-fg  placeholder:text-faint transition focus:border-brand-500 focus:outline-none focus:ring-3 focus:ring-brand-500/15",
          withIcon ? "pl-9" : "pl-3",
          className
        )}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
        title={visible ? "Masquer" : "Afficher"}
        onMouseDown={(e) => e.preventDefault()} // garde le focus dans le champ
        onClick={() => setVisible((v) => !v)}
        className="absolute right-1.5 top-1/2 z-10 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted transition hover:bg-hover hover:text-fg"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
});
