import type { ButtonHTMLAttributes } from "react";

const VARIANTS = {
  primary: "bg-brand-600 text-[#fff] shadow-sm hover:brightness-110 disabled:opacity-50",
  secondary: "border border-gray-300 bg-surface text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50",
  danger: "bg-[#dc2626] text-[#fff] shadow-sm hover:brightness-110 disabled:opacity-50",
  ghost: "text-gray-600 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-40",
};

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
