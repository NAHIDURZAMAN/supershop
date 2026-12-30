import type { Config } from "tailwindcss";

/** `rgb(var(--x) / <alpha-value>)` so opacity modifiers (bg-gray-900/40) keep working. */
const scale = (prefix: string, steps: number[]) => Object.fromEntries(steps.map((s) => [s, `rgb(var(--${prefix}-${s}) / <alpha-value>)`]));
const solid = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      // All theme variables, set in index.css; `brand` follows the business's own colour.
      colors: {
        gray: scale("gray", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        brand: scale("brand", [50, 100, 200, 300, 500, 600, 700]),
        surface: solid("surface"),
      },
      boxShadow: { card: "0 1px 2px rgb(16 24 40 / 0.04), 0 4px 16px -6px rgb(16 24 40 / 0.08)", lift: "0 10px 28px -10px rgb(16 24 40 / 0.22)", brand: "0 8px 20px -8px rgb(var(--brand-600) / 0.55)" },
    },
  },
  plugins: [],
} satisfies Config;
