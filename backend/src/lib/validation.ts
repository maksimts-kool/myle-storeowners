import { z } from "zod";

/** Rejects C0/C1 control characters, which have no business in a name. */
export function isPrintable(value: string): boolean {
  return [...value].every((char) => {
    const code = char.codePointAt(0)!;
    return code > 0x1f && code !== 0x7f && (code < 0x80 || code > 0x9f);
  });
}

export const shopNameSchema = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters")
  .max(40, "Keep the name under 40 characters")
  .refine(isPrintable, "The name contains characters that can't be shown");
