import type { FastifyBaseLogger } from "fastify";
import type { NotificationLog, Prisma, ShopNameProposal, Store, StoreVersion } from "@prisma/client";
import { localDebugModeEnabled, type Config } from "../config.js";
import type { prisma as database } from "../db.js";
import { gameOwnerIds } from "./access.js";
import type { RobloxIdentityService } from "./roblox-identity.js";
import { versionLabel } from "./store-service.js";

type Db = typeof database;

/** Maps each kind of DM to the per-user switch on NotificationPreference. */
export const PREFERENCE_FIELD = {
  submission_received: "submissionReceived",
  submission_approved: "submissionApproved",
  submission_declined: "submissionDeclined",
  submission_published: "submissionPublished",
  store_assigned: "storeAssigned",
  store_removed: "storeRemoved",
  name_approved: "nameApproved",
  name_declined: "nameDeclined",
  review_needed: "reviewNeeded",
  name_review_needed: "nameReviewNeeded",
} as const;

export type NotificationKind = keyof typeof PREFERENCE_FIELD;

export interface NotificationField {
  name: string;
  value: string;
  inline?: boolean;
}

interface NotifyInput {
  discordId: string;
  kind: NotificationKind;
  storeCode: string;
  versionLabel?: string;
  title: string;
  /** What happened, then what to do next. */
  message: string;
  fields?: NotificationField[];
  /** Page in the portal the DM is about, e.g. "/stores/A1". */
  path: string;
  recipientName?: string | null;
}

// Same meaning as the status colours in the portal.
const COLORS = { waiting: 0xf5a524, good: 0x1fa971, bad: 0xd9364f, live: 0x0fa3c7, info: 0x5b6b8c } as const;

const KIND_COLOR: Record<NotificationKind, number> = {
  submission_received: COLORS.info,
  submission_approved: COLORS.good,
  submission_declined: COLORS.bad,
  submission_published: COLORS.live,
  store_assigned: COLORS.good,
  store_removed: COLORS.info,
  name_approved: COLORS.good,
  name_declined: COLORS.bad,
  review_needed: COLORS.waiting,
  name_review_needed: COLORS.waiting,
};

/** Waits before each retry. After the last one the DM is marked failed. */
const RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000, 2 * 60 * 60_000];

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Text a member typed, shown as typed instead of as Discord formatting. */
const plain = (text: string, max = 200) => clip(text, max).replace(/[\\*_~`|>[\]]/g, "\\$&");

type Delivery =
  | { ok: true; recipientName?: string }
  | { ok: false; detail: string; retry: boolean; recipientName?: string };

/**
 * Discord DMs, sent through the bot's authenticated `/internal/notify` endpoint.
 *
 * Every DM is first written to NotificationLog and sent from there in the
 * background. The request that caused it never waits for Discord, a restart
 * does not lose it, and the log always holds the exact text.
 */
export class Notifier {
  private timer: NodeJS.Timeout | null = null;
  private draining: Promise<void> | null = null;
  private stopped = false;

  constructor(
    private readonly db: Db,
    private readonly config: Config,
    private readonly log: FastifyBaseLogger,
    private readonly identity: RobloxIdentityService,
  ) {}

  private get enabled(): boolean {
    return Boolean(this.config.BOT_NOTIFY_URL && this.config.BOT_NOTIFY_SECRET);
  }

  // --- Sending ---------------------------------------------------------------

  async start(intervalMs = 15_000): Promise<void> {
    // A row left SENDING was cut off by a restart. Sending it twice is better
    // than not at all.
    await this.db.notificationLog.updateMany({ where: { status: "SENDING" }, data: { status: "QUEUED" } })
      .catch((error: unknown) => this.log.error({ error }, "Could not requeue interrupted notifications"));
    this.timer = setInterval(() => void this.drain(), intervalMs);
    this.timer.unref?.();
    void this.drain();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    await this.draining;
  }

  /** Sends everything that is due, oldest first, one at a time. */
  drain(): Promise<void> {
    this.draining ??= this.sendDue()
      .catch((error: unknown) => this.log.error({ error }, "Notification queue pass failed"))
      .finally(() => { this.draining = null; });
    return this.draining;
  }

  private async sendDue(): Promise<void> {
    while (!this.stopped) {
      const next = await this.db.notificationLog.findFirst({
        where: { status: "QUEUED", nextAttemptAt: { lte: new Date() } },
        orderBy: { createdAt: "asc" },
      });
      if (!next) return;
      await this.db.notificationLog.update({
        where: { id: next.id },
        data: { status: "SENDING", attempts: { increment: 1 } },
      });
      await this.settle(next, await this.deliver(next));
    }
  }

  private async settle(row: NotificationLog, result: Delivery): Promise<void> {
    const recipient = result.recipientName ? { recipientName: result.recipientName } : {};
    if (result.ok) {
      await this.db.notificationLog.update({
        where: { id: row.id },
        data: { status: "SENT", sentAt: new Date(), detail: null, ...recipient },
      });
      return;
    }
    const delay = result.retry ? RETRY_DELAYS_MS[row.attempts] : undefined;
    this.log.warn({ kind: row.kind, detail: result.detail, willRetry: delay !== undefined }, "Could not deliver a notification");
    await this.db.notificationLog.update({
      where: { id: row.id },
      data: {
        detail: result.detail,
        ...recipient,
        ...(delay !== undefined
          ? { status: "QUEUED", nextAttemptAt: new Date(Date.now() + delay) }
          : { status: "FAILED" }),
      },
    });
  }

  private async deliver(row: NotificationLog): Promise<Delivery> {
    if (!this.enabled) return { ok: false, detail: "notifications_disabled", retry: false };
    let response: Response;
    try {
      response = await fetch(this.config.BOT_NOTIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.config.BOT_NOTIFY_SECRET}` },
        body: JSON.stringify({
          discordId: row.discordId,
          title: row.title,
          message: row.message,
          ...(Array.isArray(row.fields) && row.fields.length > 0 ? { fields: row.fields } : {}),
          ...(row.color !== null ? { color: row.color } : {}),
          ...(row.url ? { url: row.url, buttonLabel: "Open in portal" } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      // After a timeout the DM may well have arrived, so it is not sent again
      // on its own; a game owner can decide to.
      return error instanceof Error && error.name === "TimeoutError"
        ? { ok: false, detail: "bot_timeout", retry: false }
        : { ok: false, detail: "bot_unreachable", retry: true };
    }
    const body = await response.json().catch(() => ({})) as { error?: unknown; recipientName?: unknown };
    const recipient = typeof body.recipientName === "string" ? { recipientName: body.recipientName } : {};
    if (response.ok) return { ok: true, ...recipient };
    return {
      ok: false,
      detail: typeof body.error === "string" ? body.error : `bot_status_${response.status}`,
      retry: response.status === 429 || response.status >= 500,
      ...recipient,
    };
  }

  // --- Queueing --------------------------------------------------------------

  /** Whether the recipient still wants this kind of DM (defaults to yes). */
  private async wants(discordId: string, kind: NotificationKind): Promise<boolean> {
    const pref = await this.db.notificationPreference.findUnique({ where: { discordId } });
    return pref ? pref[PREFERENCE_FIELD[kind]] : true;
  }

  /** The last name this person's DMs were logged under. */
  private async lastKnownName(discordId: string): Promise<string | null> {
    const row = await this.db.notificationLog.findFirst({
      where: { discordId, recipientName: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { recipientName: true },
    });
    return row?.recipientName ?? null;
  }

  private linkTo(path: string): string | null {
    // Discord refuses links to localhost, and would refuse the DM with them.
    if (localDebugModeEnabled(this.config)) return null;
    return `${this.config.PUBLIC_BASE_URL.replace(/\/+$/, "")}${path}`;
  }

  /** Best-effort by contract: a DM must never fail the action behind it. */
  private async queue(inputs: NotifyInput[]): Promise<void> {
    for (const input of inputs) {
      try {
        const wanted = await this.wants(input.discordId, input.kind);
        await this.db.notificationLog.create({
          data: {
            discordId: input.discordId,
            recipientName: input.recipientName ?? await this.lastKnownName(input.discordId),
            kind: input.kind,
            storeCode: input.storeCode,
            versionLabel: input.versionLabel ?? null,
            status: wanted ? "QUEUED" : "SKIPPED",
            detail: wanted ? null : "turned_off",
            title: clip(input.title, 256),
            message: clip(input.message, 2000),
            ...(input.fields ? { fields: input.fields as unknown as Prisma.InputJsonValue } : {}),
            color: KIND_COLOR[input.kind],
            url: this.linkTo(input.path),
          },
        });
      } catch (error) {
        this.log.error({ kind: input.kind, error }, "Could not queue a notification");
      }
    }
    void this.drain();
  }

  /**
   * Sends a failed DM again as a new entry, so the log keeps both. Returns null
   * when it cannot be: not failed, already sent again, or from before the text
   * was saved.
   */
  async resend(id: string): Promise<NotificationLog | null> {
    const copy = await this.db.$transaction(async (tx) => {
      const claimed = await tx.notificationLog.updateMany({
        where: { id, status: "FAILED", resentAt: null, title: { not: null } },
        data: { resentAt: new Date() },
      });
      if (claimed.count === 0) return null;
      const row = await tx.notificationLog.findUniqueOrThrow({ where: { id } });
      return tx.notificationLog.create({
        data: {
          discordId: row.discordId,
          recipientName: row.recipientName,
          kind: row.kind,
          storeCode: row.storeCode,
          versionLabel: row.versionLabel,
          title: row.title,
          message: row.message,
          ...(row.fields !== null ? { fields: row.fields as Prisma.InputJsonValue } : {}),
          color: row.color,
          url: row.url,
        },
      });
    });
    if (copy) void this.drain();
    return copy;
  }

  // --- The DMs ---------------------------------------------------------------

  private storeName(store: Store): string {
    return store.displayName === `Store ${store.code}` ? store.code : `${store.code} · ${plain(store.displayName)}`;
  }

  private aboutVersion(store: Store, version: StoreVersion): NotificationField[] {
    return [
      { name: "Store", value: this.storeName(store), inline: true },
      { name: "Version", value: versionLabel(store.code, version.versionNumber), inline: true },
      { name: "File", value: plain(version.fileName) },
    ];
  }

  private toUploader(
    kind: NotificationKind,
    store: Store,
    version: StoreVersion,
    text: { title: string; message: string; extra?: NotificationField[] },
  ): NotifyInput {
    return {
      discordId: version.uploadedByDiscordId,
      recipientName: version.uploadedByName,
      kind,
      storeCode: store.code,
      versionLabel: versionLabel(store.code, version.versionNumber),
      title: text.title,
      message: text.message,
      fields: [...this.aboutVersion(store, version), ...(text.extra ?? [])],
      path: `/stores/${encodeURIComponent(store.code)}`,
    };
  }

  private async toGameOwners(input: Omit<NotifyInput, "discordId" | "recipientName" | "path">): Promise<NotifyInput[]> {
    return (await gameOwnerIds(this.db, this.config)).map((discordId) => ({ ...input, discordId, path: "/admin/review" }));
  }

  /** A new file came in: confirm it to the uploader, ask the game owners to review. */
  async submissionReceived(store: Store, version: StoreVersion): Promise<void> {
    const label = versionLabel(store.code, version.versionNumber);
    await this.queue([this.toUploader("submission_received", store, version, {
      title: `${label} is waiting for review`,
      message: "Your file arrived. A game owner checks it next, so there is nothing you need to do.",
    })]);
    // The name is looked up after the response: it can take the bot seconds.
    void (async () => {
      const name = await this.identity.usernameForDiscord(version.uploadedByDiscordId) ?? version.uploadedByName;
      const uploader = name ? plain(name) : "A store owner";
      await this.queue(await this.toGameOwners({
        kind: "review_needed",
        storeCode: store.code,
        versionLabel: label,
        title: `${label} needs your review`,
        message: `${uploader} uploaded a new file. Download it, then publish, approve or decline it.`,
        fields: [
          ...this.aboutVersion(store, version),
          { name: "Uploaded by", value: uploader },
          ...(version.note ? [{ name: "Note", value: plain(version.note, 500) }] : []),
        ],
      }));
    })().catch((error: unknown) => this.log.error({ error }, "Could not notify the game owners"));
  }

  async submissionApproved(store: Store, version: StoreVersion): Promise<void> {
    await this.queue([this.toUploader("submission_approved", store, version, {
      title: `${versionLabel(store.code, version.versionNumber)} was approved`,
      message: "A game owner puts it in the game next. You'll get another message when it is live.",
    })]);
  }

  async submissionDeclined(store: Store, version: StoreVersion): Promise<void> {
    await this.queue([this.toUploader("submission_declined", store, version, {
      title: `${versionLabel(store.code, version.versionNumber)} was declined`,
      message: version.reviewNote
        ? "The file was deleted. Fix what's listed below, then upload a new one."
        : "The file was deleted. No reason was given, so ask a game owner what to change before you upload a new one.",
      ...(version.reviewNote ? { extra: [{ name: "Reason", value: clip(version.reviewNote, 1024) }] } : {}),
    })]);
  }

  async submissionPublished(store: Store, version: StoreVersion): Promise<void> {
    await this.queue([this.toUploader("submission_published", store, version, {
      title: `${versionLabel(store.code, version.versionNumber)} is live in the game`,
      message: "Your build is in the mall now. Upload a new file whenever you want to change it.",
    })]);
  }

  /** Tells the previous and the new owner about a handover. */
  async ownerChanged(
    store: Store,
    previous: { discordId: string; name: string | null } | null,
    next: { discordId: string; name: string | null } | null,
  ): Promise<void> {
    const about = [{ name: "Store", value: this.storeName(store), inline: true }];
    await this.queue([
      ...(previous ? [{
        discordId: previous.discordId,
        recipientName: previous.name,
        kind: "store_removed" as const,
        storeCode: store.code,
        title: `You no longer manage store ${store.code}`,
        message: "You can't upload to it or download its files any more. If this looks wrong, ask a game owner.",
        fields: about,
        path: "/stores",
      }] : []),
      ...(next ? [{
        discordId: next.discordId,
        recipientName: next.name,
        kind: "store_assigned" as const,
        storeCode: store.code,
        title: `Store ${store.code} is yours`,
        message: "Download the template, build your store, and upload it in the portal. You can suggest a shop name there too.",
        fields: about,
        path: `/stores/${encodeURIComponent(store.code)}`,
      }] : []),
    ]);
  }

  async nameProposed(store: Store, proposal: ShopNameProposal): Promise<void> {
    await this.queue(await this.toGameOwners({
      kind: "name_review_needed",
      storeCode: store.code,
      title: `New shop name for ${store.code}`,
      message: "The owner suggested a shop name. Approve or decline it in the review queue.",
      fields: [
        { name: "Suggested name", value: plain(proposal.name) },
        { name: "Store", value: this.storeName(store), inline: true },
        ...(proposal.proposedByName ? [{ name: "Suggested by", value: plain(proposal.proposedByName), inline: true }] : []),
      ],
    }));
  }

  async nameReviewed(store: Store, proposal: ShopNameProposal): Promise<void> {
    const approved = proposal.status === "APPROVED";
    await this.queue([{
      discordId: proposal.proposedByDiscordId,
      recipientName: proposal.proposedByName,
      kind: approved ? "name_approved" : "name_declined",
      storeCode: store.code,
      title: approved ? `Your shop name for ${store.code} was approved` : `Your shop name for ${store.code} was declined`,
      message: approved
        ? "Everyone sees it on the mall map now."
        : "The current name stays. You can suggest a different one in the portal.",
      fields: [
        { name: "Shop name", value: plain(proposal.name) },
        { name: "Store", value: store.code, inline: true },
        ...(!approved && proposal.reviewNote ? [{ name: "Reason", value: clip(proposal.reviewNote, 1024) }] : []),
      ],
      path: `/stores/${encodeURIComponent(store.code)}`,
    }]);
  }
}
