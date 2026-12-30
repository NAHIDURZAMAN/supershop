/** Turns the business's colour into the shades the interface uses, for light and dark. */
export function applyBrand(hex: string, dark: boolean) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (to: number, amount: number) => rgb.map((c) => Math.round(c + (to - c) * amount)).join(" ");
  const shades: Record<number, string> = dark
    ? { 50: mix(20, 0.78), 100: mix(20, 0.68), 200: mix(20, 0.5), 300: mix(20, 0.3), 500: mix(255, 0.2), 600: mix(255, 0), 700: mix(255, 0.45) }
    : { 50: mix(255, 0.92), 100: mix(255, 0.85), 200: mix(255, 0.7), 300: mix(255, 0.5), 500: mix(255, 0.15), 600: mix(0, 0), 700: mix(0, 0.18) };
  for (const [step, value] of Object.entries(shades)) document.documentElement.style.setProperty(`--brand-${step}`, value);
}
