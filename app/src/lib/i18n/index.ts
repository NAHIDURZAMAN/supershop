import { bn } from "./bn";

export type Translate = (english: string) => string;

/** The English text is the key; anything without a translation (such as a name the business typed) stays as it is. */
export const translator =
  (language: "en" | "bn"): Translate =>
  (english) =>
    language === "bn" && Object.hasOwn(bn, english) ? bn[english] : english;
