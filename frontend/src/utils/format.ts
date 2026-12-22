const UNITS = ["B", "KB", "MB", "GB"];

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  return `${(bytes / 1024 ** exp).toFixed(exp === 0 ? 0 : 1)} ${UNITS[exp]}`;
}

const dateTime = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatDay = (iso: string) => day.format(new Date(iso));

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const MAX_UPLOAD_MB = 250;
export const ACCEPTED_FILES = [".rbxl", ".rbxlx"];

/** Why a file can't be uploaded, or null when it can. */
export function fileProblem(file: File): string | null {
  if (!ACCEPTED_FILES.some((ext) => file.name.toLowerCase().endsWith(ext))) {
    return `“${file.name}” isn't a Roblox place file. Save your build as .rbxl or .rbxlx.`;
  }
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `“${file.name}” is ${formatBytes(file.size)}. The limit is ${MAX_UPLOAD_MB} MB.`;
  return null;
}
