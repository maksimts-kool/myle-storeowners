import { randomUUID } from "node:crypto";
import path from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import type { Store, StoreVersion } from "@prisma/client";
import type { RouteDeps } from "../deps.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { streamDownload } from "../lib/download.js";
import { isPrintable, shopNameSchema } from "../lib/validation.js";
import {
  assertAllowedExtension,
  deleteFile,
  deleteStoreDirectory,
  saveMultipartFile,
  templateFilePath,
} from "../services/file-storage.js";
import { roomSchema } from "../services/room.js";
import {
  defaultDisplayName,
  floorForCode,
  loadStore,
  lockStore,
  toStoreDetail,
  toTemplateDto,
  toVersionDto,
  versionLabel,
  type Tx,
} from "../services/store-service.js";

const discordId = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .refine((v) => v === null || /^\d{5,25}$/.test(v), "Invalid Discord ID");

// `null` clears a stored room layout; omitting the field leaves it untouched.
const roomInput = roomSchema.nullable();

/** Prisma needs DbNull (not null) to clear a nullable Json column. */
function roomValue(room: z.infer<typeof roomInput>): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return room === null ? Prisma.DbNull : (room as Prisma.InputJsonValue);
}

const storeFields = {
  // Null goes back to plain "Store A1".
  shopName: shopNameSchema.nullable().optional(),
  floor: z.coerce.number().int().min(1).max(10).optional(),
  status: z.enum(["OPEN", "CLOSED", "VACANT"]).optional(),
  hidden: z.boolean().optional(),
  ownerDiscordId: discordId.optional(),
  // The version the in-game sign shows. The sign is edited by hand, so a game
  // owner can correct this at any time; uploads continue after it.
  versionNumber: z.number().int().min(1, "Use a version from 1 to 9999").max(9999, "Use a version from 1 to 9999").nullable().optional(),
  room: roomInput.optional(),
};

const createStoreSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,16}$/, "Code must be 1-16 letters, digits, - or _"),
  ...storeFields,
});
const updateStoreSchema = z.object(storeFields);

const reviewSchema = z.object({ reviewNote: z.string().trim().max(1000).optional() });

// A submission's file name is only a label: the bytes live under the version id,
// so a rename may not change the extension the stored file was saved with.
const renameFileSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine((v) => !/[\\/]/.test(v), "A file name cannot contain a path")
    .refine((v) => isPrintable(v), "A file name cannot contain control characters")
    .refine((v) => path.basename(v) === v && v !== "." && v !== "..", "Use a plain file name"),
});

/** An owner and a status that agree: a vacant store has no owner, and the other way round. */
function settleStatus(status: Store["status"] | undefined, owner: string | null, fallback: Store["status"]): Store["status"] {
  if (status === "VACANT" && owner) throw badRequest("vacant_with_owner", "A vacant store can't have an owner");
  if (status) return status;
  if (owner && fallback === "VACANT") return "OPEN";
  if (!owner && fallback === "OPEN") return "VACANT";
  return fallback;
}

type VersionParams = { Params: { code: string; id: string } };

export function registerAdminRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config, notifier, robloxIdentity } = deps;
  const admin = { preHandler: app.requireEffectiveAdmin };
  const adminView = (request: FastifyRequest) => ({
    discordId: request.user.sub, isAdmin: true, isOwner: false, permissions: request.access.permissions,
  });

  async function detail(request: FastifyRequest, code: string) {
    const store = await loadStore(db, code);
    if (!store) throw notFound("store_not_found", "This store doesn't exist");
    return toStoreDetail(store, { ...adminView(request), isOwner: store.ownerDiscordId === request.user.sub });
  }

  async function verifiedOwner(id: string): Promise<string> {
    const owner = await robloxIdentity.verifiedMemberForDiscord(id);
    if (!owner) throw badRequest("owner_not_verified", "Select a verified member from the list");
    return owner.robloxUsername ?? owner.discordName;
  }

  // The portal never accepts a typed Discord ID. It receives the bot's list of
  // Bloxlink-verified members that are still in the configured Discord server.
  app.get("/api/admin/verified-members", admin, async () => ({ members: await robloxIdentity.verifiedMembers() }));

  // Everything that waits for a game owner: files to review, files approved but
  // not yet in the game, and suggested shop names.
  app.get("/api/admin/review", admin, async () => {
    const [versions, names] = await Promise.all([
      db.storeVersion.findMany({
        where: { status: { in: ["PENDING", "APPROVED"] } },
        include: { store: true },
        orderBy: { createdAt: "asc" },
      }),
      db.shopNameProposal.findMany({ where: { status: "PENDING" }, include: { store: true }, orderBy: { createdAt: "asc" } }),
    ]);
    const shopName = (store: Store) => (store.displayName === defaultDisplayName(store.code) ? null : store.displayName);
    return {
      versions: versions.map((v) => ({
        ...toVersionDto(v),
        storeCode: v.storeCode,
        shopName: shopName(v.store),
        // Uploaded before the store was handed to its current owner.
        fromPreviousOwner: v.store.ownerSince !== null && v.createdAt < v.store.ownerSince,
      })),
      names: names.map((n) => ({
        id: n.id,
        storeCode: n.storeCode,
        name: n.name,
        currentName: shopName(n.store),
        proposedByName: n.proposedByName,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  });

  app.post("/api/admin/stores", admin, async (request, reply) => {
    const input = createStoreSchema.parse(request.body);
    const taken = () => conflict("store_exists", `Store ${input.code} already exists`);
    if (await db.store.findUnique({ where: { code: input.code } })) throw taken();
    const ownerDiscordId = input.ownerDiscordId ?? null;
    const store = await db.store.create({
      data: {
        code: input.code,
        floor: input.floor ?? floorForCode(input.code),
        displayName: input.shopName ?? defaultDisplayName(input.code),
        status: settleStatus(input.status, ownerDiscordId, ownerDiscordId ? "OPEN" : "VACANT"),
        hidden: input.hidden ?? false,
        ownerDiscordId,
        ownerDisplayName: ownerDiscordId ? await verifiedOwner(ownerDiscordId) : null,
        ownerSince: ownerDiscordId ? new Date() : null,
        signVersion: input.versionNumber ?? null,
        startingVersion: input.versionNumber ?? 0,
        room: roomValue(input.room ?? null),
      },
    }).catch((error: unknown) => {
      throw (error as { code?: string }).code === "P2002" ? taken() : error;
    });
    if (ownerDiscordId) await notifier.ownerChanged(store, null, { discordId: ownerDiscordId, name: store.ownerDisplayName });
    return reply.code(201).send({ store: await detail(request, store.code) });
  });

  /**
   * Sets the version the sign shows. With a published file that is the file's
   * own number, so the portal can never show two different ones.
   */
  async function setVersionNumber(tx: Tx, store: Store, versionNumber: number | null): Promise<Prisma.StoreUpdateInput> {
    const live = await tx.storeVersion.findFirst({ where: { storeCode: store.code, status: "PUBLISHED" } });
    if ((live?.versionNumber ?? store.signVersion) === versionNumber) return {};
    if (versionNumber === null) {
      if (live) throw badRequest("version_required", "A store with a live file needs a version number");
      return { signVersion: null };
    }
    if (live) {
      const taken = await tx.storeVersion.findUnique({
        where: { storeCode_versionNumber: { storeCode: store.code, versionNumber } },
      });
      if (taken) throw conflict("version_number_taken", `${versionLabel(store.code, versionNumber)} is already another file in this store's history`);
      await tx.storeVersion.update({ where: { id: live.id }, data: { versionNumber } });
    }
    return { signVersion: versionNumber, startingVersion: versionNumber };
  }

  app.patch<{ Params: { code: string } }>("/api/admin/stores/:code", admin, async (request) => {
    const input = updateStoreSchema.parse(request.body);
    const { code } = request.params;
    const before = await db.store.findUnique({ where: { code } });
    if (!before) throw notFound("store_not_found", "This store doesn't exist");
    // Asked before the row is locked: the bot can take seconds to answer. The
    // current owner is not checked again, so a store stays editable while the
    // bot is away or after its owner left the server.
    const newOwnerName = input.ownerDiscordId && input.ownerDiscordId !== before.ownerDiscordId
      ? await verifiedOwner(input.ownerDiscordId)
      : null;

    const { store, previous } = await db.$transaction(async (tx) => {
      const current = await lockStore(tx, code);
      if (!current) throw notFound("store_not_found", "This store doesn't exist");
      const ownerId = input.ownerDiscordId === undefined ? current.ownerDiscordId : input.ownerDiscordId;
      const handover = ownerId !== current.ownerDiscordId;
      if (handover && ownerId && !newOwnerName) throw conflict("store_changed", "The owner was changed by someone else. Reload and try again");
      if (handover) {
        // A new owner starts fresh, so the old owner's open suggestion is void.
        await tx.shopNameProposal.updateMany({ where: { storeCode: code, status: "PENDING" }, data: { status: "REPLACED" } });
      }
      const updated = await tx.store.update({
        where: { code },
        data: {
          ...(input.floor !== undefined ? { floor: input.floor } : {}),
          ...(input.shopName !== undefined ? { displayName: input.shopName ?? defaultDisplayName(code) } : {}),
          ...(input.hidden !== undefined ? { hidden: input.hidden } : {}),
          ...(input.room !== undefined ? { room: roomValue(input.room) } : {}),
          ...(input.versionNumber !== undefined ? await setVersionNumber(tx, current, input.versionNumber) : {}),
          ...(input.status !== undefined || handover ? { status: settleStatus(input.status, ownerId, current.status) } : {}),
          ...(handover ? { ownerDiscordId: ownerId, ownerDisplayName: newOwnerName, ownerSince: ownerId ? new Date() : null } : {}),
        },
      });
      return { store: updated, previous: handover ? current : null };
    });

    if (previous) {
      await notifier.ownerChanged(
        store,
        previous.ownerDiscordId ? { discordId: previous.ownerDiscordId, name: previous.ownerDisplayName } : null,
        store.ownerDiscordId ? { discordId: store.ownerDiscordId, name: store.ownerDisplayName } : null,
      );
    }
    return { store: await detail(request, code) };
  });

  // Delete a store, its rows (cascade), and its files on disk.
  app.delete<{ Params: { code: string } }>("/api/admin/stores/:code", admin, async (request) => {
    const store = await db.store.findUnique({ where: { code: request.params.code } });
    if (!store) throw notFound("store_not_found", "This store doesn't exist");
    await db.store.delete({ where: { code: store.code } });
    await deleteStoreDirectory(config, store.code);
    return { ok: true };
  });

  // Rename the file on a submission. Only the label changes — the stored bytes
  // are named after the version id — so the extension has to stay put.
  app.patch<VersionParams>("/api/admin/stores/:code/versions/:id", admin, async (request) => {
    const { fileName } = renameFileSchema.parse(request.body ?? {});
    const version = await db.storeVersion.findFirst({ where: { id: request.params.id, storeCode: request.params.code } });
    if (!version) throw notFound("version_not_found", "This version doesn't exist");
    if (!version.filePath) throw badRequest("version_file_removed", "This submission's file is no longer on the server");
    assertAllowedExtension(fileName);
    const storedExtension = path.extname(version.filePath).toLowerCase();
    if (path.extname(fileName).toLowerCase() !== storedExtension) {
      throw badRequest("extension_mismatch", `Keep the ${storedExtension} extension of the stored file`);
    }
    return { version: toVersionDto(await db.storeVersion.update({ where: { id: version.id }, data: { fileName } })) };
  });

  /** Runs one review step on a version while nothing else can touch its store. */
  async function review(
    request: FastifyRequest<VersionParams>,
    from: StoreVersion["status"][],
    refusal: string,
    apply: (tx: Tx, store: Store, version: StoreVersion, note: { reviewNote?: string }) => Promise<StoreVersion>,
  ): Promise<{ store: Store; version: StoreVersion; before: StoreVersion }> {
    const { reviewNote } = reviewSchema.parse(request.body ?? {});
    return db.$transaction(async (tx) => {
      const store = await lockStore(tx, request.params.code);
      const before = store && await tx.storeVersion.findFirst({ where: { id: request.params.id, storeCode: store.code } });
      if (!store || !before) throw notFound("version_not_found", "This version doesn't exist");
      if (!from.includes(before.status) || !before.filePath) throw badRequest("not_reviewable", refusal);
      const version = await apply(tx, store, before, reviewNote ? { reviewNote } : {});
      return { store, version, before };
    });
  }

  app.post<VersionParams>("/api/admin/stores/:code/versions/:id/approve", admin, async (request) => {
    const { store, version } = await review(request, ["PENDING"], "Only a file waiting for review can be approved", (tx, _store, v, note) =>
      tx.storeVersion.update({ where: { id: v.id }, data: { status: "APPROVED", reviewedByDiscordId: request.user.sub, ...note } }));
    await notifier.submissionApproved(store, version);
    return { version: toVersionDto(version) };
  });

  // Declining is the end of the road for a submission: the rejected file is
  // deleted from the server and the row is left as a history entry only.
  app.post<VersionParams>("/api/admin/stores/:code/versions/:id/decline", admin, async (request) => {
    const { store, version, before } = await review(
      request,
      ["PENDING", "APPROVED"],
      "Only a file that isn't live yet can be declined",
      (tx, _store, v, note) => tx.storeVersion.update({
        where: { id: v.id },
        data: { status: "DECLINED", filePath: "", endedAt: new Date(), reviewedByDiscordId: request.user.sub, ...note },
      }),
    );
    await deleteFile(before.filePath).catch((error: unknown) => {
      request.log.error({ operation: "declined_file_delete", versionId: version.id, error }, "Could not delete the declined file");
    });
    await notifier.submissionDeclined(store, version);
    return { version: toVersionDto(version) };
  });

  // Publishing a replaced version again is how a bad build is rolled back.
  app.post<VersionParams>("/api/admin/stores/:code/versions/:id/publish", admin, async (request) => {
    const { store, version } = await review(
      request,
      ["PENDING", "APPROVED", "SUPERSEDED"],
      "This version can't be published",
      async (tx, current, v, note) => {
        const now = new Date();
        // The old live file, and anything older that was approved but never
        // went in, now belong to the past.
        await tx.storeVersion.updateMany({
          where: {
            storeCode: current.code,
            id: { not: v.id },
            OR: [{ status: "PUBLISHED" }, { status: "APPROVED", versionNumber: { lt: v.versionNumber } }],
          },
          data: { status: "SUPERSEDED", endedAt: now },
        });
        await tx.store.update({ where: { code: current.code }, data: { signVersion: v.versionNumber } });
        return tx.storeVersion.update({
          where: { id: v.id },
          data: { status: "PUBLISHED", publishedAt: now, endedAt: null, reviewedByDiscordId: request.user.sub, ...note },
        });
      },
    );
    await notifier.submissionPublished(store, version);
    return { version: toVersionDto(version) };
  });

  async function reviewName(request: FastifyRequest<{ Params: { id: string } }>, status: "APPROVED" | "DECLINED") {
    const { reviewNote } = reviewSchema.parse(request.body ?? {});
    const found = await db.shopNameProposal.findUnique({ where: { id: request.params.id } });
    if (!found) throw notFound("proposal_not_found", "This suggestion doesn't exist");
    const { store, proposal } = await db.$transaction(async (tx) => {
      await lockStore(tx, found.storeCode);
      const claimed = await tx.shopNameProposal.updateMany({
        where: { id: found.id, status: "PENDING" },
        data: { status, reviewNote: reviewNote || null, reviewedByDiscordId: request.user.sub, reviewedAt: new Date() },
      });
      if (claimed.count === 0) throw badRequest("proposal_settled", "This suggestion was already handled or replaced by a newer one");
      return {
        proposal: await tx.shopNameProposal.findUniqueOrThrow({ where: { id: found.id } }),
        store: status === "APPROVED"
          ? await tx.store.update({ where: { code: found.storeCode }, data: { displayName: found.name } })
          : await tx.store.findUniqueOrThrow({ where: { code: found.storeCode } }),
      };
    });
    await notifier.nameReviewed(store, proposal);
    return { ok: true };
  }

  app.post<{ Params: { id: string } }>("/api/admin/names/:id/approve", admin, (request) => reviewName(request, "APPROVED"));
  app.post<{ Params: { id: string } }>("/api/admin/names/:id/decline", admin, (request) => reviewName(request, "DECLINED"));

  // --- Templates -------------------------------------------------------------

  app.get("/api/admin/templates", admin, async () => {
    const templates = await db.templateFile.findMany({ orderBy: [{ storeCode: "asc" }, { createdAt: "desc" }] });
    return { templates: templates.map(toTemplateDto) };
  });

  app.post<{ Params: { code: string } }>("/api/admin/stores/:code/template", admin, async (request, reply) => {
    const store = await db.store.findUnique({ where: { code: request.params.code } });
    if (!store) throw notFound("store_not_found", "This store doesn't exist");
    return uploadTemplate(deps, request, reply, store.code);
  });

  // A global template is offered to every store without one of its own.
  app.post("/api/admin/templates", admin, async (request, reply) => uploadTemplate(deps, request, reply, null));

  app.get<{ Params: { id: string } }>("/api/admin/templates/:id/download", admin, async (request, reply) => {
    const template = await db.templateFile.findUnique({ where: { id: request.params.id } });
    if (!template) throw notFound("template_not_found", "This template doesn't exist");
    return streamDownload(reply, template.filePath, template.fileName);
  });

  app.delete<{ Params: { id: string } }>("/api/admin/templates/:id", admin, async (request) => {
    const template = await db.templateFile.findUnique({ where: { id: request.params.id } });
    if (!template) throw notFound("template_not_found", "This template doesn't exist");
    await db.templateFile.delete({ where: { id: template.id } });
    await deleteFile(template.filePath);
    return { ok: true };
  });
}

async function uploadTemplate(deps: RouteDeps, request: FastifyRequest, reply: FastifyReply, storeCode: string | null) {
  const upload = await request.file();
  if (!upload) throw badRequest("no_file", "A file is required");
  const ext = assertAllowedExtension(upload.filename);
  const id = randomUUID();
  const saved = await saveMultipartFile(deps.config, upload, templateFilePath(deps.config, storeCode, id, ext));
  try {
    const template = await deps.db.templateFile.create({
      data: {
        id,
        storeCode,
        fileName: upload.filename,
        filePath: saved.filePath,
        fileSize: BigInt(saved.fileSize),
        uploadedByDiscordId: request.user.sub,
      },
    });
    return reply.code(201).send({ template: toTemplateDto(template) });
  } catch (error) {
    await deleteFile(saved.filePath).catch(() => undefined);
    throw error;
  }
}
