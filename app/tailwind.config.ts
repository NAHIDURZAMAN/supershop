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
        side: solid("side"),
      },
      boxShadow: { card: "0 1px 2px rgb(15 23 42 / 0.06), 0 1px 3px rgb(15 23 42 / 0.04)" },
    },
  },
  plugins: [],
} satisfies Config;
