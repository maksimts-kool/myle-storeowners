import type { Config } from "../config.js";
import type { prisma as database } from "../db.js";

type Db = typeof database;

/**
 * What store owners may do in their own store, and what members may see and do
 * in every store. Game owners are not in here: they may always do everything.
 * The defaults apply until a game owner changes something.
 */
export const DEFAULT_PERMISSIONS = {
  ownerUpload: true,
  ownerDownload: true,
  ownerHistory: true,
  ownerSuggestName: true,
  ownerTemplates: true,
  memberOwners: true,
  memberFileDetails: true,
  memberRooms: true,
  memberDownload: false,
  memberTemplates: false,
};

export type Permissions = typeof DEFAULT_PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(DEFAULT_PERMISSIONS) as (keyof Permissions)[];

/** Read again for every request, so a change also reaches people already logged in. */
export interface Access {
  isGameOwner: boolean;
  permissions: Permissions;
}

export async function loadPermissions(db: Db): Promise<Permissions> {
  const saved = await db.rolePermissions.findUnique({ where: { id: 1 } });
  if (!saved) return { ...DEFAULT_PERMISSIONS };
  return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, saved[key]])) as Permissions;
}

/** Set on the server and not removable in the portal, so nobody can lock every game owner out. */
export const isFixedGameOwner = (config: Config, discordId: string): boolean => config.ADMIN_DISCORD_IDS.includes(discordId);

export async function isGameOwner(db: Db, config: Config, discordId: string): Promise<boolean> {
  return isFixedGameOwner(config, discordId) || await db.gameOwner.findUnique({ where: { discordId } }) !== null;
}

export async function gameOwnerIds(db: Db, config: Config): Promise<string[]> {
  const added = await db.gameOwner.findMany({ select: { discordId: true } });
  return [...new Set([...config.ADMIN_DISCORD_IDS, ...added.map((owner) => owner.discordId)])];
}

export async function loadAccess(db: Db, config: Config, discordId: string): Promise<Access> {
  const [owner, permissions] = await Promise.all([isGameOwner(db, config, discordId), loadPermissions(db)]);
  return { isGameOwner: owner, permissions };
}
