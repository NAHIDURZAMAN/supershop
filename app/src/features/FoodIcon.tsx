import { useState, type ReactNode } from "react";
import type { FoodCategory, FoodItem } from "@/api";

/** Drawings for the menu, on a 64 × 64 canvas. Inline, so they look the same on every device and work offline. */

const PLATE = (
  <>
    <ellipse cx="32" cy="48" rx="28" ry="9" fill="#cbd5e1" />
    <ellipse cx="32" cy="46" rx="28" ry="9" fill="#f8fafc" />
    <ellipse cx="32" cy="46" rx="20" ry="5.5" fill="#e2e8f0" />
  </>
);

/** A bowl with its filling: `food` is the surface color, `children` what floats on it. */
function Bowl({ food, bowl = "#f1f5f9", shade = "#cbd5e1", children }: { food: string; bowl?: string; shade?: string; children?: ReactNode }) {
  return (
    <>
      <path d="M22 55h20l-2 4H24z" fill={shade} />
      <path d="M5 29c0 17 11 27 27 27s27-10 27-27z" fill={bowl} />
      <path d="M44 53c9-4 15-12 15-24h-6c0 11-3 19-9 24z" fill={shade} />
      <ellipse cx="32" cy="29" rx="27" ry="10" fill={bowl} />
      <ellipse cx="32" cy="29.5" rx="23.5" ry="7.8" fill={food} />
      {children}
    </>
  );
}

const Steam = () => (
  <path d="M25 13c-3-3 3-5 0-9M33 13c-3-3 3-5 0-9M41 13c-3-3 3-5 0-9" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" opacity=".7" />
);

const Biscuit = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <ellipse cy="2.5" rx="15" ry="9" fill="#a8621b" />
    <ellipse rx="15" ry="9" fill="#e5a64b" />
    <ellipse rx="11.5" ry="6.4" fill="none" stroke="#c07f2c" strokeWidth="1.2" />
    <path d="M-5-2h.01M0-3h.01M5-2h.01M-5 2h.01M0 3h.01M5 2h.01" stroke="#8f5216" strokeWidth="2" strokeLinecap="round" />
  </g>
);

const Dumpling = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M-11 6c-3-9 5-15 11-15S14-3 11 6c-3 4-19 4-22 0z" fill="#fdf6e3" stroke="#d9c79c" />
    <path d="M0-9c-2 4-6 7-8 12M0-9c-.5 5-2 9-2.5 14M0-9c1 5 3 9 3.5 13M0-9c3 4 6 7 8 11" fill="none" stroke="#d9c79c" strokeWidth="1.2" strokeLinecap="round" />
    <circle cy="-9" r="2.2" fill="#efe0b6" />
  </g>
);

const Bread = ({ x, y, tilt = 0 }: { x: number; y: number; tilt?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
    <path d="M-14-6c-5-9 4-12 14-12s19 3 14 12v20c0 2-1 3-3 3h-22c-2 0-3-1-3-3z" fill="#b8712a" />
    <path d="M-11-6c-4-7 3-9 11-9s15 2 11 9v18c0 1.5-.5 2-2 2h-18c-1.5 0-2-.5-2-2z" fill="#f3c886" />
    <path d="M-6-7l12 12M-7 1l8 8M1-9l7 7" stroke="#dba355" strokeWidth="2" strokeLinecap="round" />
  </g>
);

const Leaf = ({ x, y, turn = 0 }: { x: number; y: number; turn?: number }) => (
  <path transform={`translate(${x} ${y}) rotate(${turn})`} d="M0 0c3-5 9-5 12-2-3 5-9 5-12 2z" fill="#22a34a" />
);

const DRAWINGS: Record<string, ReactNode> = {
  "milk-tea": (
    <>
      <Steam />
      <ellipse cx="30" cy="54" rx="26" ry="6" fill="#cbd5e1" />
      <ellipse cx="30" cy="52.5" rx="26" ry="6" fill="#f8fafc" />
      <path d="M46 26c14-3 15 16-3 17" fill="none" stroke="#e2e8f0" strokeWidth="4" />
      <path d="M10 23h40c0 18-7 29-20 29S10 41 10 23z" fill="#f8fafc" />
      <path d="M50 23c0 17-6 27-16 29 7-6 9-16 9-29z" fill="#dbe3ec" />
      <ellipse cx="30" cy="23" rx="20" ry="6" fill="#e2e8f0" />
      <ellipse cx="30" cy="23.5" rx="17" ry="4.5" fill="#c4854a" />
      <ellipse cx="25" cy="22.8" rx="7" ry="1.5" fill="#dba975" />
    </>
  ),
  "black-tea": (
    <>
      <Steam />
      <ellipse cx="30" cy="54" rx="26" ry="6" fill="#cbd5e1" />
      <ellipse cx="30" cy="52.5" rx="26" ry="6" fill="#f8fafc" />
      <path d="M46 27c13-3 14 14-3 15" fill="none" stroke="#cbd5e1" strokeWidth="3.5" />
      <path d="M10 21h40c0 20-7 31-20 31S10 41 10 21z" fill="#dbe7f0" />
      <path d="M12.5 27h35c-1 14-7 22.5-17.5 22.5S13.5 41 12.5 27z" fill="#8f2f10" />
      <path d="M41 27h6.5c-1 13-6.5 21-15 22.3C38 45 41 37 41 27z" fill="#6b1f0a" />
      <ellipse cx="30" cy="27" rx="17.5" ry="4.5" fill="#b5471b" />
      <ellipse cx="25" cy="26.3" rx="7" ry="1.5" fill="#d9713a" />
      <ellipse cx="30" cy="21" rx="20" ry="5.5" fill="none" stroke="#f8fafc" strokeWidth="1.5" />
      <path d="M16 32c.5 6 2.5 10 5 13" fill="none" stroke="#e59a6d" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  biscuit: (
    <>
      <Biscuit x={21} y={42} />
      <Biscuit x={43} y={43} />
      <Biscuit x={32} y={27} />
    </>
  ),
  cake: (
    <>
      {PLATE}
      <path d="M10 30l34-13 10 13v14H10z" fill="#e8b878" />
      <path d="M10 30h44v5H10z" fill="#7b4320" />
      <path d="M10 39h44v3H10z" fill="#7b4320" />
      <path d="M10 30l34-13 10 13z" fill="#93532a" />
      <path d="M44 17l10 13v14h-3V30z" fill="#5f3216" opacity=".5" />
      <circle cx="40" cy="19" r="4" fill="#ef4444" />
      <path d="M40 15c0-3 2-5 5-5" fill="none" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  "thai-soup": (
    <>
      <g fill="#f6c445" stroke="#d99a1c" strokeWidth=".8">
        <rect x="39" y="5" width="4.5" height="26" rx="1" transform="rotate(8 41 18)" />
        <rect x="46" y="7" width="4.5" height="24" rx="1" transform="rotate(18 48 19)" />
        <rect x="33" y="8" width="4.5" height="22" rx="1" transform="rotate(-4 35 19)" />
        <rect x="51" y="12" width="4.5" height="20" rx="1" transform="rotate(30 53 22)" />
      </g>
      <Bowl food="#e8743b">
        <path d="M12 29c3-3 8-3 10 0-2 3-8 3-10 0zM26 33c3-2 7-2 9 0-2 2-7 2-9 0z" fill="#fbe3c2" />
        <circle cx="25" cy="26" r="2.5" fill="#dc2626" />
        <Leaf x={18} y={33} turn={-20} />
        <Leaf x={30} y={28} turn={10} />
      </Bowl>
    </>
  ),
  "clear-soup": (
    <>
      <Steam />
      <Bowl food="#f1dc93">
        <path d="M13 28c3-5 11-5 13 0-3 4-10 4-13 0zM36 31c3-5 11-5 13 0-3 4-10 4-13 0z" fill="#fffaf0" stroke="#dcc99a" strokeWidth=".8" />
        <ellipse cx="31" cy="26" rx="3.5" ry="1.8" fill="#f97316" />
        <ellipse cx="29" cy="33.5" rx="3" ry="1.5" fill="#f97316" />
        <Leaf x={34} y={27} turn={-15} />
        <Leaf x={17} y={33} turn={10} />
      </Bowl>
    </>
  ),
  momo: (
    <>
      {PLATE}
      <Dumpling x={18} y={39} />
      <Dumpling x={46} y={39} />
      <Dumpling x={32} y={30} />
    </>
  ),
  sandwich: (
    <>
      <path d="M6 46L34 12l24 34z" fill="#b8712a" />
      <path d="M11 44L34 17l19 27z" fill="#f6d7a2" />
      <path d="M5 45h54v5c-4 3-6-1-9 1s-6-1-9 1-6-1-9 1-6-1-9 1-6-1-9 1-6 0-9-2z" fill="#4ade80" />
      <path d="M7 44h50v4H7z" fill="#fca5a5" />
      <path d="M7 42h50v3H7z" fill="#fde047" />
      <rect x="5" y="51" width="54" height="7" rx="2.5" fill="#c98438" />
      <rect x="5" y="51" width="54" height="3" rx="1.5" fill="#f0c27c" />
    </>
  ),
  toast: (
    <>
      <Bread x={39} y={34} tilt={10} />
      <Bread x={24} y={37} tilt={-6} />
      <path d="M18 34l10-2 2 7-10 2z" fill="#fde68a" stroke="#f5c84c" strokeWidth=".8" />
    </>
  ),
  haleem: (
    <Bowl food="#a8642a" bowl="#b4532a" shade="#8a3b1b">
      <path d="M11 30c3-3 5 2 8-1M24 34c3-3 5 2 8-1M17 26c3-3 4 1 7-1" fill="none" stroke="#5f2f0e" strokeWidth="2" strokeLinecap="round" />
      <path d="M38 31a8 6 0 0116-3z" fill="#fde047" stroke="#ca9a04" strokeWidth=".8" />
      <Leaf x={27} y={28} turn={-10} />
      <Leaf x={34} y={34} turn={15} />
      <path d="M36 25l6-2" stroke="#fcd9a5" strokeWidth="2" strokeLinecap="round" />
    </Bowl>
  ),
  "dal-muri": (
    <>
      <g fill="#fdf3d7" stroke="#d8c08a" strokeWidth=".7">
        {[[13, 25, 20], [20, 20, -20], [27, 16, 30], [34, 19, -10], [28, 23, 5], [20, 26, 40], [36, 25, 25], [12, 29, -10], [27, 28, -30]].map(([x, y, r]) => (
          <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="4.5" ry="2.6" transform={`rotate(${r} ${x} ${y})`} />
        ))}
      </g>
      <Bowl food="#d99a2b">
        <g fill="#fdf3d7" stroke="#d8c08a" strokeWidth=".7">
          {[[14, 28, 10], [22, 26, -25], [29, 28, 15], [21, 31, 30], [30, 33, -10]].map(([x, y, r]) => (
            <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="4.5" ry="2.6" transform={`rotate(${r} ${x} ${y})`} />
          ))}
        </g>
        <circle cx="43" cy="24" r="6.5" fill="#a4571b" />
        <circle cx="50" cy="29" r="5.5" fill="#bb6a24" />
        <path d="M40 22l2 1M45 26l1-2M49 28l2 1M41 26h1" stroke="#6b330c" strokeWidth="1.5" strokeLinecap="round" />
      </Bowl>
    </>
  ),
  puri: (
    <>
      {PLATE}
      <ellipse cx="24" cy="39" rx="17" ry="8.5" fill="#b8701f" />
      <ellipse cx="24" cy="36.5" rx="17" ry="8.5" fill="#eeb04a" />
      <ellipse cx="29" cy="28" rx="16" ry="8" fill="#b8701f" />
      <ellipse cx="29" cy="25.5" rx="16" ry="8" fill="#f4bd5b" />
      <ellipse cx="25" cy="23" rx="6" ry="2.4" fill="#fbd68d" />
      <circle cx="49" cy="40" r="6" fill="#4ade80" stroke="#15803d" strokeWidth="1.5" />
      <circle cx="49" cy="40" r="2.5" fill="#dcfce7" />
      <circle cx="42" cy="46" r="5" fill="#ef4444" stroke="#b91c1c" />
      <path d="M42 43v6M39 46h6" stroke="#fecaca" strokeWidth="1.2" />
    </>
  ),
  guava: (
    <>
      <path d="M26 12c13 0 20 10 20 22S38 56 26 56 6 46 6 34s7-22 20-22z" fill="#84b83a" />
      <path d="M14 22c-5 6-5 15-2 21" fill="none" stroke="#b5dc73" strokeWidth="3" strokeLinecap="round" />
      <path d="M26 13c0-4 2-7 5-8" fill="none" stroke="#7c5a2b" strokeWidth="2.5" strokeLinecap="round" />
      <Leaf x={30} y={9} turn={5} />
      <circle cx="43" cy="42" r="16" fill="#84b83a" />
      <circle cx="43" cy="42" r="13.5" fill="#fdf5e6" />
      <circle cx="43" cy="42" r="7.5" fill="#f9b4ab" />
      <path d="M43 37h.01M47 39h.01M48 43h.01M45 46h.01M41 46h.01M38 43h.01M39 39h.01M43 42h.01" stroke="#d6a45c" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  apple: (
    <>
      <path d="M32 20c-6-5-24-4-24 14 0 13 9 24 16 24 4 0 5-2 8-2s4 2 8 2c7 0 16-11 16-24 0-18-18-19-24-14z" fill="#dc2626" />
      <path d="M56 34c0 13-9 24-16 24-2 0-3-.5-4.5-1 9-4 14-14 13-25-.5-6-3-11-7-14 8 0 14.5 5 14.5 16z" fill="#a91b1b" />
      <path d="M15 29c1-5 4-7 8-7" fill="none" stroke="#fca5a5" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M32 21c0-6 1-10 4-14" fill="none" stroke="#7c4a1e" strokeWidth="3" strokeLinecap="round" />
      <path d="M36 14c3-7 11-9 17-7-3 7-10 10-17 7z" fill="#22a34a" />
    </>
  ),
  malta: (
    <>
      <circle cx="26" cy="31" r="21" fill="#f59e0b" />
      <path d="M12 24c2-5 6-8 11-9" fill="none" stroke="#fcd34d" strokeWidth="3.5" strokeLinecap="round" />
      <Leaf x={26} y={11} turn={-15} />
      <circle cx="44" cy="43" r="16" fill="#f59e0b" />
      <circle cx="44" cy="43" r="14" fill="#fff3d6" />
      {[0, 60, 120, 180, 240, 300].map((turn) => (
        <path key={turn} transform={`rotate(${turn} 44 43)`} d="M44 41.500l-5.5-9.500c3-2.5 8-2.5 11 0z" fill="#fbad2f" />
      ))}
    </>
  ),
};

/** Drawings an admin can choose from. */
export const DRAWING_KEYS = Object.keys(DRAWINGS);

/** Shown for an unknown drawing key. */
const CATEGORY_DRAWING: Record<FoodCategory, string> = { cakes: "cake", drinks: "milk-tea", snacks: "biscuit", meals: "clear-soup", fruits: "apple" };

/** For a saved food whose menu entry is gone. */
export const UNKNOWN_FOOD = { icon: "", category: "meals", imageUrl: null } as const;

/** The food's uploaded picture, or its drawing when there is none (or it fails to load). */
export function FoodIcon({ item, className = "" }: { item: Pick<FoodItem, "icon" | "category" | "imageUrl">; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (item.imageUrl && item.imageUrl !== broken) {
    return <img src={item.imageUrl} alt="" draggable={false} onError={() => setBroken(item.imageUrl)} className={`rounded-md object-cover ${className}`} />;
  }
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      {DRAWINGS[item.icon] ?? DRAWINGS[CATEGORY_DRAWING[item.category]]}
    </svg>
  );
}
