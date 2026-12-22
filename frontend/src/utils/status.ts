import type { IconName } from "../components/icons";
import type { MessageStatus, StoreState, VersionStatus } from "../api/client";

export type Tone = "live" | "waiting" | "good" | "bad" | "quiet";

export const STORE_STATE: Record<StoreState, { label: string; tone: Tone; icon: IconName }> = {
  live: { label: "Live", tone: "live", icon: "inGame" },
  review: { label: "In review", tone: "waiting", icon: "waiting" },
  approved: { label: "Approved", tone: "good", icon: "approve" },
  declined: { label: "Declined", tone: "bad", icon: "decline" },
  empty: { label: "No build yet", tone: "quiet", icon: "build" },
  vacant: { label: "Vacant", tone: "quiet", icon: "vacant" },
  closed: { label: "Closed", tone: "quiet", icon: "closed" },
};

export const VERSION_STATUS: Record<VersionStatus, { label: string; tone: Tone }> = {
  PENDING: { label: "In review", tone: "waiting" },
  APPROVED: { label: "Approved", tone: "good" },
  PUBLISHED: { label: "Live", tone: "live" },
  DECLINED: { label: "Declined", tone: "bad" },
  SUPERSEDED: { label: "Replaced", tone: "quiet" },
  REPLACED: { label: "Not reviewed", tone: "quiet" },
};

export const MESSAGE_STATUS: Record<MessageStatus, { label: string; tone: Tone; icon?: IconName }> = {
  sent: { label: "Sent", tone: "good" },
  waiting: { label: "Waiting", tone: "waiting" },
  failed: { label: "Failed", tone: "bad" },
  skipped: { label: "Skipped", tone: "quiet", icon: "muted" },
};

export const MESSAGE_KIND: Record<string, string> = {
  submission_received: "File received",
  submission_approved: "File approved",
  submission_declined: "File declined",
  submission_published: "File live",
  store_assigned: "Store assigned",
  store_removed: "Store removed",
  name_approved: "Shop name approved",
  name_declined: "Shop name declined",
  review_needed: "File to review",
  name_review_needed: "Shop name to review",
};

const KIND_ICON: Record<string, IconName> = {
  submission_received: "fileReceived",
  submission_approved: "fileApproved",
  submission_declined: "fileDeclined",
  submission_published: "inGame",
  store_assigned: "store",
  store_removed: "storeLost",
  name_approved: "name",
  name_declined: "nameDeclined",
  review_needed: "review",
  name_review_needed: "review",
};
export const messageIcon = (kind: string): IconName => KIND_ICON[kind] ?? "message";

/** Kinds from before elections were removed still sit in the log. */
export const messageKind = (kind: string) => MESSAGE_KIND[kind] ?? (kind.startsWith("application_") ? "Election (old)" : kind);

const FAILURE: Record<string, string> = {
  turned_off: "They turned this kind of message off.",
  dms_closed: "Their DMs are closed, or they left the server.",
  notifications_disabled: "The portal isn't connected to a bot.",
  notify_disabled: "The bot isn't set up to send portal messages.",
  invalid_authentication: "The bot rejected the portal's password.",
  bot_unreachable: "The bot didn't answer.",
  bot_timeout: "The bot took too long to answer. The message may still have arrived.",
  discord_not_ready: "The bot isn't connected to Discord.",
  dm_send_failed: "Discord refused the message.",
};

export const failureReason = (detail: string) => FAILURE[detail] ?? `Unknown problem (${detail}).`;
