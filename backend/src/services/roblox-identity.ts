import type { FastifyBaseLogger } from "fastify";
import type { Config } from "../config.js";
import { serviceUnavailable } from "../lib/errors.js";

export interface VerifiedMember {
  discordId: string;
  discordName: string;
  robloxUsername: string | null;
}

/** Resolves a Discord user to their Roblox username through the bot's Bloxlink service. */
export class RobloxIdentityService {
  constructor(
    private readonly config: Config,
    private readonly log: FastifyBaseLogger,
  ) {}

  private endpointFor(path: string): string | null {
    if (!this.config.BOT_NOTIFY_URL || !this.config.BOT_NOTIFY_SECRET) return null;
    const url = new URL(this.config.BOT_NOTIFY_URL);
    if (!url.pathname.endsWith("/internal/notify")) return null;
    url.pathname = url.pathname.replace(/\/internal\/notify$/, path);
    return url.toString();
  }

  async usernameForDiscord(discordId: string): Promise<string | null> {
    const endpoint = this.endpointFor("/internal/roblox-username/");
    if (!endpoint) return null;
    try {
      const response = await fetch(`${endpoint}${encodeURIComponent(discordId)}`, {
        headers: { Authorization: `Bearer ${this.config.BOT_NOTIFY_SECRET}` },
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        this.log.warn({ status: response.status }, "Bot Roblox username lookup failed");
        return null;
      }
      const body = await response.json() as { username?: unknown };
      return typeof body.username === "string" && body.username.trim() ? body.username : null;
    } catch (error) {
      this.log.warn({ error }, "Bot Roblox username lookup failed");
      return null;
    }
  }

  /** False when no bot is set up at all, so there is nobody to pick or verify. */
  get configured(): boolean {
    return this.endpointFor("/internal/verified-members") !== null;
  }

  /**
   * Bloxlink-verified members who still belong to the bot's Discord server.
   * Throws 503 when the bot cannot say, because "we could not check" must never
   * be reported to a member as "you are not verified".
   */
  async verifiedMembers(): Promise<VerifiedMember[]> {
    const endpoint = this.endpointFor("/internal/verified-members");
    if (!endpoint) throw botUnavailable();
    let body: { members?: unknown };
    try {
      const response = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${this.config.BOT_NOTIFY_SECRET}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      body = await response.json() as { members?: unknown };
    } catch (error) {
      this.log.warn({ error }, "Bot verified-member lookup failed");
      throw botUnavailable();
    }
    const members = Array.isArray(body.members) ? body.members.flatMap(parseMember) : [];
    // The bot answers an empty list while it is not connected to Discord.
    if (members.length === 0) throw botUnavailable();
    return members;
  }

  /** The member, or null when the bot answered and they are not verified. */
  async verifiedMemberForDiscord(discordId: string): Promise<VerifiedMember | null> {
    const members = await this.verifiedMembers();
    const member = members.find((candidate) => candidate.discordId === discordId);
    if (!member) return null;
    return {
      ...member,
      robloxUsername: member.robloxUsername ?? await this.usernameForDiscord(discordId),
    };
  }
}

const botUnavailable = () =>
  serviceUnavailable("bot_unavailable", "The Discord bot isn't answering, so members can't be checked. Try again in a few minutes.");

function parseMember(member: unknown): VerifiedMember[] {
  if (!member || typeof member !== "object") return [];
  const { discordId, discordName, robloxUsername } = member as Record<string, unknown>;
  if (typeof discordId !== "string" || !/^\d{5,25}$/.test(discordId)) return [];
  if (typeof discordName !== "string" || !discordName.trim()) return [];
  return [{
    discordId,
    discordName,
    robloxUsername: typeof robloxUsername === "string" && robloxUsername.trim() ? robloxUsername : null,
  }];
}
