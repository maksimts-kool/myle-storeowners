import type { Tone } from "../utils/status";
import { Icon, type IconName } from "./icons";

const TONE_ICON: Record<Tone, IconName> = { live: "inGame", waiting: "waiting", good: "approve", bad: "decline", quiet: "history" };

/** Says it with a shape and a word, never with colour alone. */
export function Status({ tone, label, icon = TONE_ICON[tone] }: { tone: Tone; label: string; icon?: IconName }) {
  return <span className="status" data-tone={tone}><Icon name={icon} />{label}</span>;
}
