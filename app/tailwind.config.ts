import type { Config } from "tailwindcss";

/** `rgb(var(--x) / <alpha-value>)` so opacity modifiers (bg-gray-900/40) keep working. */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (prefix: string, steps: number[]) => Object.fromEntries(steps.map((s) => [s, v(`${prefix}-${s}`)]));

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  // `dark:` follows the in-app theme switch (data-theme on <html>), not the OS setting.
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      // The gray scale and the tinted (light) shades of the accent colors are theme variables,
      // defined in index.css for light and dark. Saturated shades (600+) stay fixed.
      colors: {
        gray: scale("gray", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        violet: scale("violet", [50, 100, 200, 300, 600, 700]),
        red: scale("red", [50, 100, 200, 300, 600, 700]),
        amber: scale("amber", [50, 100, 300]),
      },
    },
  },
  plugins: [],
} satisfies Config;
