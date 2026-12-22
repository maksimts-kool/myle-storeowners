import type { Prisma, ShopNameProposal, Store, StoreVersion, TemplateFile } from "@prisma/client";
import type { prisma as database } from "../db.js";
import type { Permissions } from "./access.js";
import { parseRoom, type RoomSpec } from "./room.js";

type Db = typeof database;
export type Tx = Prisma.TransactionClient;

export type StoreWithFiles = Store & {
  versions: StoreVersion[];
  templates: TemplateFile[];
  nameProposals: ShopNameProposal[];
};

/** Who is asking. Every store DTO is cut down to what this person may see. */
export interface Viewer {
  discordId: string;
  isAdmin: boolean;
  isOwner: boolean;
  permissions: Permissions;
}

/** What this person may do with a store. Every route and every button goes by this. */
export interface Abilities {
  upload: boolean;
  /** Files from the store's history that they can see. */
  downloadFiles: boolean;
  /** The live file, whoever built it. */
  downloadLive: boolean;
  suggestName: boolean;
  downloadTemplates: boolean;
}

export function abilities({ isAdmin, isOwner, permissions: may }: Viewer): Abilities {
  return {
    upload: isAdmin || (isOwner && may.ownerUpload),
    downloadFiles: isAdmin || (isOwner && may.ownerDownload),
    downloadLive: isAdmin || may.memberDownload,
    // A game owner sets the name in the store's settings, unless the store is theirs.
    suggestName: isOwner && (isAdmin || may.ownerSuggestName),
    downloadTemplates: isAdmin || (isOwner && may.ownerTemplates) || may.memberTemplates,
  };
}

/**
 * Where a store stands, for the person asking. Members only ever get the public
 * half (vacant, closed, empty, live); review progress is between the owner and
 * the game owners.
 */
export type StoreState = "vacant" | "closed" | "empty" | "review" | "approved" | "declined" | "live";

export interface VersionDto {
  id: string;
  label: string;
  versionNumber: number;
  status: StoreVersion["status"];
  fileName: string;
  fileSize: number;
  /** False once the upload has left the server — a declined submission. */
  hasFile: boolean;
  note: string | null;
  reviewNote: string | null;
  uploadedByDiscordId: string;
  uploadedByName: string | null;
  uploadedAt: string;
  publishedAt: string | null;
  endedAt: string | null;
}

export interface TemplateDto {
  id: string;
  storeCode: string | null;
  fileName: string;
  fileSize: number;
  createdAt: string;
}

export interface NameProposalDto {
  id: string;
  name: string;
  status: ShopNameProposal["status"];
  reviewNote: string | null;
  createdAt: string;
}

export interface StoreSummaryDto {
  code: string;
  floor: number;
  /** The approved shop name, or null while the store only has its code. */
  shopName: string | null;
  status: Store["status"];
  hidden: boolean;
  state: StoreState;
  ownerDiscordId: string | null;
  ownerDisplayName: string | null;
  /** True when there is an owner this person may not see. */
  ownerHidden: boolean;
  /** The version the in-game sign should show, e.g. "A1-v5". */
  liveLabel: string | null;
  liveVersionNumber: number | null;
  currentVersion: {
    versionNumber: number;
    label: string;
    fileName: string;
    fileSize: number;
    uploadedAt: string;
    publishedAt: string | null;
  } | null;
  room: RoomSpec | null;
  isOwner: boolean;
  canManage: boolean;
}

export interface StoreDetailDto extends StoreSummaryDto {
  /** Whether there is a live file this person may download. A new owner may not have the previous owner's. */
  canDownloadCurrent: boolean;
  can: Pick<Abilities, "upload" | "downloadFiles" | "suggestName" | "downloadTemplates">;
  versions: VersionDto[];
  templates: TemplateDto[];
  /** The owner's newest proposal while it is pending or was declined. */
  nameProposal: NameProposalDto | null;
}

const STORE_INCLUDE = {
  versions: { orderBy: { versionNumber: "desc" } },
  templates: { orderBy: { createdAt: "desc" } },
  nameProposals: { orderBy: { createdAt: "desc" }, take: 1 },
} as const;

/** The public name of a version: store code and number, "A1-v5". */
export const versionLabel = (code: string, versionNumber: number): string => `${code}-v${versionNumber}`;

export const defaultDisplayName = (code: string): string => `Store ${code}`;

export async function loadStore(db: Db, code: string): Promise<StoreWithFiles | null> {
  return db.store.findUnique({ where: { code }, include: STORE_INCLUDE });
}

export async function loadStores(db: Db): Promise<StoreWithFiles[]> {
  return db.store.findMany({ include: STORE_INCLUDE, orderBy: [{ floor: "asc" }, { code: "asc" }] });
}

/** Serialises everything that numbers, publishes or reassigns within one store. */
export async function lockStore(tx: Tx, code: string): Promise<Store | null> {
  await tx.$queryRaw`SELECT "code" FROM "Store" WHERE "code" = ${code} FOR UPDATE`;
  return tx.store.findUnique({ where: { code } });
}

export function currentPublishedVersion(store: Pick<StoreWithFiles, "versions">): StoreVersion | null {
  return store.versions.find((v) => v.status === "PUBLISHED") ?? null;
}

/**
 * The submissions this person may see and download. A handover is a fresh start:
 * an owner gets what was uploaded since they took over, plus their own files
 * from any earlier time they had the store.
 */
export function visibleVersions(store: StoreWithFiles, viewer: Viewer): StoreVersion[] {
  if (viewer.isAdmin) return store.versions;
  if (!viewer.isOwner) return [];
  const since = store.ownerSince;
  const mine = since === null
    ? store.versions
    : store.versions.filter((v) => v.createdAt >= since || v.uploadedByDiscordId === viewer.discordId);
  if (viewer.permissions.ownerHistory) return mine;
  // Without the history an owner still sees where things stand now.
  return mine.filter((v, i) => i === 0 || v.status === "PENDING" || v.status === "APPROVED" || v.status === "PUBLISHED");
}

/** The live file, if this person may download it. */
export function downloadableCurrent(store: StoreWithFiles, viewer: Viewer): StoreVersion | null {
  const can = abilities(viewer);
  const current = currentPublishedVersion(store);
  if (!current?.filePath) return null;
  if (can.downloadLive) return current;
  return can.downloadFiles && visibleVersions(store, viewer).includes(current) ? current : null;
}

export function storeState(store: StoreWithFiles, viewer: Viewer): StoreState {
  if (store.status === "VACANT") return "vacant";
  if (store.status === "CLOSED") return "closed";
  const published = currentPublishedVersion(store);
  const mine = visibleVersions(store, viewer);
  if (mine.some((v) => v.status === "PENDING")) return "review";
  if (mine.some((v) => v.status === "APPROVED")) return "approved";
  const latest = mine[0];
  // A decline stops being the news once something was published after it.
  if (latest?.status === "DECLINED" && !(published?.publishedAt && latest.endedAt && published.publishedAt > latest.endedAt)) {
    return "declined";
  }
  return published || store.signVersion ? "live" : "empty";
}

export function toVersionDto(v: StoreVersion): VersionDto {
  return {
    id: v.id,
    label: versionLabel(v.storeCode, v.versionNumber),
    versionNumber: v.versionNumber,
    status: v.status,
    fileName: v.fileName,
    fileSize: Number(v.fileSize),
    hasFile: v.filePath !== "",
    note: v.note,
    reviewNote: v.reviewNote,
    uploadedByDiscordId: v.uploadedByDiscordId,
    uploadedByName: v.uploadedByName,
    uploadedAt: v.createdAt.toISOString(),
    publishedAt: v.publishedAt?.toISOString() ?? null,
    endedAt: v.endedAt?.toISOString() ?? null,
  };
}

export function toTemplateDto(t: TemplateFile): TemplateDto {
  return {
    id: t.id,
    storeCode: t.storeCode,
    fileName: t.fileName,
    fileSize: Number(t.fileSize),
    createdAt: t.createdAt.toISOString(),
  };
}

export function toStoreSummary(store: StoreWithFiles, viewer: Viewer): StoreSummaryDto {
  const current = currentPublishedVersion(store);
  const liveVersionNumber = current?.versionNumber ?? store.signVersion;
  const { memberOwners, memberFileDetails, memberRooms } = viewer.permissions;
  const mayManage = viewer.isAdmin || viewer.isOwner;
  const seesOwner = mayManage || memberOwners;
  return {
    code: store.code,
    floor: store.floor,
    shopName: store.displayName === defaultDisplayName(store.code) ? null : store.displayName,
    status: store.status,
    hidden: store.hidden,
    state: storeState(store, viewer),
    ownerDiscordId: seesOwner ? store.ownerDiscordId : null,
    ownerDisplayName: seesOwner ? store.ownerDisplayName : null,
    ownerHidden: !seesOwner && store.ownerDiscordId !== null,
    liveLabel: liveVersionNumber ? versionLabel(store.code, liveVersionNumber) : null,
    liveVersionNumber,
    currentVersion: current && (mayManage || memberFileDetails)
      ? {
          versionNumber: current.versionNumber,
          label: versionLabel(store.code, current.versionNumber),
          fileName: current.fileName,
          fileSize: Number(current.fileSize),
          uploadedAt: current.createdAt.toISOString(),
          publishedAt: current.publishedAt?.toISOString() ?? null,
        }
      : null,
    room: mayManage || memberRooms ? parseRoom(store.room) : null,
    isOwner: viewer.isOwner,
    canManage: viewer.isAdmin,
  };
}

export function toStoreDetail(store: StoreWithFiles, viewer: Viewer): StoreDetailDto {
  const versions = visibleVersions(store, viewer);
  const mayManage = viewer.isAdmin || viewer.isOwner;
  const { upload, downloadFiles, suggestName, downloadTemplates } = abilities(viewer);
  const proposal = store.nameProposals[0];
  const showProposal = mayManage && proposal && (proposal.status === "PENDING" || proposal.status === "DECLINED")
    && (viewer.isAdmin || store.ownerSince === null || proposal.createdAt >= store.ownerSince);
  return {
    ...toStoreSummary(store, viewer),
    canDownloadCurrent: downloadableCurrent(store, viewer) !== null,
    can: { upload, downloadFiles, suggestName, downloadTemplates },
    versions: versions.map(toVersionDto),
    templates: downloadTemplates ? store.templates.map(toTemplateDto) : [],
    nameProposal: showProposal
      ? {
          id: proposal.id,
          name: proposal.name,
          status: proposal.status,
          reviewNote: proposal.reviewNote,
          createdAt: proposal.createdAt.toISOString(),
        }
      : null,
  };
}

/**
 * Floor derived from the store code: A* → 1, B* → 2, C* → 3, … (alphabet position).
 * Codes that don't start with a letter fall back to floor 1.
 */
export function floorForCode(code: string): number {
  const first = code.trim().charAt(0).toUpperCase();
  if (first < "A" || first > "Z") return 1;
  return Math.min(first.charCodeAt(0) - 64, 10);
}

/** Next version number for a store. Call with the store row locked. */
export async function nextVersionNumber(tx: Tx, store: Pick<Store, "code" | "startingVersion">): Promise<number> {
  const top = await tx.storeVersion.aggregate({ where: { storeCode: store.code }, _max: { versionNumber: true } });
  return Math.max(top._max.versionNumber ?? 0, store.startingVersion) + 1;
}
