import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { RouteDeps } from "../deps.js";
import { badRequest, HttpError, notFound } from "../lib/errors.js";
import { DEFAULT_PERMISSIONS, isFixedGameOwner, loadPermissions, type Permissions } from "../services/access.js";
import type { VerifiedMember } from "../services/roblox-identity.js";

interface PersonDto {
  discordId: string;
  /** Null when only an ID is known: a game owner set on the server while the bot is away. */
  name: string | null;
  robloxUsername: string | null;
  role: "game_owner" | "store_owner" | "member";
  /** A game owner set on the server, who can't be removed here. */
  fixed: boolean;
  /** Null when the bot can't say right now. */
  verified: boolean | null;
  storeCodes: string[];
}

const permissionsSchema = z.strictObject(
  Object.fromEntries(Object.keys(DEFAULT_PERMISSIONS).map((key) => [key, z.boolean()])) as Record<keyof Permissions, z.ZodBoolean>,
).partial();

const ROLE_ORDER = { game_owner: 0, store_owner: 1, member: 2 };

export function registerPeopleRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config, robloxIdentity } = deps;
  const admin = { preHandler: app.requireEffectiveAdmin };

  // Every verified member, plus anyone who has a store or a role but is no
  // longer verified. While the bot is away only that second group is known.
  app.get("/api/admin/people", admin, async () => {
    const [members, stores, gameOwners] = await Promise.all([
      robloxIdentity.verifiedMembers().catch((error: unknown): VerifiedMember[] | null => {
        if (error instanceof HttpError && error.code === "bot_unavailable") return null;
        throw error;
      }),
      db.store.findMany({ where: { ownerDiscordId: { not: null } }, orderBy: { code: "asc" } }),
      db.gameOwner.findMany(),
    ]);
    const verified = new Map((members ?? []).map((member) => [member.discordId, member]));
    const added = new Map(gameOwners.map((owner) => [owner.discordId, owner]));
    const ids = new Set([...verified.keys(), ...stores.map((store) => store.ownerDiscordId!), ...added.keys(), ...config.ADMIN_DISCORD_IDS]);

    const people = [...ids].map((discordId): PersonDto => {
      const member = verified.get(discordId);
      const own = stores.filter((store) => store.ownerDiscordId === discordId);
      const fixed = isFixedGameOwner(config, discordId);
      return {
        discordId,
        name: member?.discordName ?? added.get(discordId)?.displayName ?? own[0]?.ownerDisplayName ?? null,
        robloxUsername: member?.robloxUsername ?? null,
        role: fixed || added.has(discordId) ? "game_owner" : own.length > 0 ? "store_owner" : "member",
        fixed,
        verified: members ? member !== undefined : null,
        storeCodes: own.map((store) => store.code),
      };
    });
    people.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || (a.name ?? a.discordId).localeCompare(b.name ?? b.discordId));
    return { people, botAvailable: members !== null };
  });

  app.put<{ Params: { id: string } }>("/api/admin/people/:id/game-owner", admin, async (request) => {
    const { id } = request.params;
    if (isFixedGameOwner(config, id)) return { ok: true };
    const member = await robloxIdentity.verifiedMemberForDiscord(id);
    if (!member) throw badRequest("not_verified", "Only a verified member can become a game owner");
    await db.gameOwner.upsert({
      where: { discordId: id },
      create: { discordId: id, displayName: member.discordName, addedByDiscordId: request.user.sub },
      update: {},
    });
    request.log.info({ operation: "game_owner_added", discordId: id, by: request.user.sub }, "Game owner added");
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/api/admin/people/:id/game-owner", admin, async (request) => {
    const { id } = request.params;
    if (isFixedGameOwner(config, id)) throw badRequest("fixed_game_owner", "This game owner is set on the server and can only be removed there");
    if (id === request.user.sub) throw badRequest("own_role", "You can't remove your own role. Ask another game owner");
    const { count } = await db.gameOwner.deleteMany({ where: { discordId: id } });
    if (count === 0) throw notFound("not_a_game_owner", "This person isn't a game owner");
    request.log.info({ operation: "game_owner_removed", discordId: id, by: request.user.sub }, "Game owner removed");
    return { ok: true };
  });

  app.get("/api/admin/permissions", admin, async () => ({ permissions: await loadPermissions(db) }));

  app.patch("/api/admin/permissions", admin, async (request) => {
    const input = permissionsSchema.parse(request.body ?? {});
    const changes = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as Partial<Permissions>;
    await db.rolePermissions.upsert({
      where: { id: 1 },
      create: { id: 1, ...DEFAULT_PERMISSIONS, ...changes, updatedByDiscordId: request.user.sub },
      update: { ...changes, updatedByDiscordId: request.user.sub },
    });
    request.log.info({ operation: "permissions_changed", changes, by: request.user.sub }, "Permissions changed");
    return { permissions: await loadPermissions(db) };
  });
}
