import { randomUUID } from "node:crypto";
import path from "node:path";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { RouteDeps } from "../deps.js";
import { viewerOf } from "../auth/plugin.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { streamDownload } from "../lib/download.js";
import { shopNameSchema } from "../lib/validation.js";
import { assertAllowedExtension, deleteFile, saveMultipartFile, versionFilePath } from "../services/file-storage.js";
import {
  abilities,
  defaultDisplayName,
  downloadableCurrent,
  loadStore,
  loadStores,
  lockStore,
  nextVersionNumber,
  toStoreDetail,
  toStoreSummary,
  toTemplateDto,
  toVersionDto,
  visibleVersions,
  type StoreWithFiles,
  type Viewer,
} from "../services/store-service.js";

export function registerStoreRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config, notifier } = deps;
  const member = { preHandler: app.authenticate };

  async function viewableStore(request: FastifyRequest, code: string): Promise<{ store: StoreWithFiles; viewer: Viewer }> {
    const store = await loadStore(db, code);
    if (!store) throw notFound("store_not_found", "This store doesn't exist");
    const viewer = viewerOf(app, request, store);
    if (store.hidden && !viewer.isAdmin && !viewer.isOwner) throw notFound("store_not_found", "This store doesn't exist");
    return { store, viewer };
  }

  async function managedStore(request: FastifyRequest, code: string): Promise<{ store: StoreWithFiles; viewer: Viewer }> {
    const access = await viewableStore(request, code);
    if (!access.viewer.isAdmin && !access.viewer.isOwner) throw forbidden("not_your_store", "Only this store's owner can do that");
    return access;
  }

  const switchedOff = () => forbidden("not_permitted", "Game owners have turned this off");

  app.get("/api/stores", member, async (request) => {
    const stores = await loadStores(db);
    return {
      stores: stores.flatMap((store) => {
        const viewer = viewerOf(app, request, store);
        return store.hidden && !viewer.isAdmin && !viewer.isOwner ? [] : [toStoreSummary(store, viewer)];
      }),
    };
  });

  app.get<{ Params: { code: string } }>("/api/stores/:code", member, async (request) => {
    const { store, viewer } = await viewableStore(request, request.params.code);
    const detail = toStoreDetail(store, viewer);
    // A store without its own template falls back to the global ones.
    if (abilities(viewer).downloadTemplates && detail.templates.length === 0) {
      const globals = await db.templateFile.findMany({ where: { storeCode: null }, orderBy: { createdAt: "desc" } });
      detail.templates = globals.map(toTemplateDto);
    }
    return { store: detail };
  });

  // Owner (or admin) uploads a new store file for review. The row is created
  // only once the whole file is on disk, so nobody can review half an upload.
  app.post<{ Params: { code: string } }>("/api/stores/:code/versions", member, async (request, reply) => {
    const { store, viewer } = await managedStore(request, request.params.code);
    if (!abilities(viewer).upload) throw switchedOff();
    if (store.status !== "OPEN") throw badRequest("store_not_open", "This store isn't open, so it can't take uploads");

    const upload = await request.file();
    if (!upload) throw badRequest("no_file", "A file is required");
    const ext = assertAllowedExtension(upload.filename);
    const noteField = upload.fields?.note;
    const note = noteField && !Array.isArray(noteField) && noteField.type === "field"
      ? String(noteField.value).trim().slice(0, 1000)
      : "";

    const id = randomUUID();
    const saved = await saveMultipartFile(config, upload, versionFilePath(config, store.code, id, ext));
    try {
      const result = await db.$transaction(async (tx) => {
        const current = await lockStore(tx, store.code);
        if (!current) throw notFound("store_not_found", "This store doesn't exist");
        // A long upload can outlast a handover or the store closing.
        const now = viewerOf(app, request, current);
        if (!now.isAdmin && !now.isOwner) throw forbidden("not_your_store", "This store was given to someone else during your upload");
        if (current.status !== "OPEN") throw badRequest("store_not_open", "This store was closed during your upload");

        // Only the newest file waits for review. Approved ones are untouched.
        await tx.storeVersion.updateMany({
          where: { storeCode: store.code, status: "PENDING" },
          data: { status: "REPLACED", endedAt: new Date() },
        });
        const versionNumber = await nextVersionNumber(tx, current);
        await tx.store.update({ where: { code: store.code }, data: { startingVersion: versionNumber } });
        const version = await tx.storeVersion.create({
          data: {
            id,
            storeCode: store.code,
            versionNumber,
            fileName: upload.filename,
            filePath: saved.filePath,
            fileSize: BigInt(saved.fileSize),
            checksum: saved.checksum,
            uploadedByDiscordId: request.user.sub,
            uploadedByName: request.user.globalName ?? request.user.username,
            note: note || null,
          },
        });
        return { store: current, version };
      });
      await notifier.submissionReceived(result.store, result.version);
      return reply.code(201).send({ version: toVersionDto(result.version) });
    } catch (error) {
      await deleteFile(saved.filePath).catch(() => undefined);
      throw error;
    }
  });

  // The owner suggests a shop name; it is shown once a game owner approves it.
  app.post<{ Params: { code: string } }>("/api/stores/:code/name", member, async (request, reply) => {
    const { name } = z.object({ name: shopNameSchema }).parse(request.body ?? {});
    const { store, viewer } = await managedStore(request, request.params.code);
    if (!viewer.isOwner) throw forbidden("not_your_store", "Change the name in the store's settings instead");
    if (!abilities(viewer).suggestName) throw switchedOff();
    if (name === store.displayName || name === defaultDisplayName(store.code)) {
      throw badRequest("same_name", "The store already has this name");
    }
    const proposal = await db.$transaction(async (tx) => {
      const current = await lockStore(tx, store.code);
      if (!current || !viewerOf(app, request, current).isOwner) throw forbidden("not_your_store", "This store isn't yours any more");
      await tx.shopNameProposal.updateMany({ where: { storeCode: store.code, status: "PENDING" }, data: { status: "REPLACED" } });
      return tx.shopNameProposal.create({
        data: {
          storeCode: store.code,
          name,
          proposedByDiscordId: request.user.sub,
          proposedByName: request.user.globalName ?? request.user.username,
        },
      });
    });
    await notifier.nameProposed(store, proposal);
    return reply.code(201).send({ ok: true });
  });

  app.get<{ Params: { code: string; id: string } }>("/api/stores/:code/versions/:id/download", member, async (request, reply) => {
    const { store, viewer } = await managedStore(request, request.params.code);
    if (!abilities(viewer).downloadFiles) throw switchedOff();
    const version = visibleVersions(store, viewer).find((v) => v.id === request.params.id);
    if (!version?.filePath) throw notFound("version_not_found", "This file isn't available");
    return streamDownload(reply, version.filePath, version.fileName);
  });

  app.get<{ Params: { code: string } }>("/api/stores/:code/current/download", member, async (request, reply) => {
    const { store, viewer } = await viewableStore(request, request.params.code);
    const can = abilities(viewer);
    if (!can.downloadFiles && !can.downloadLive) throw switchedOff();
    const current = downloadableCurrent(store, viewer);
    if (!current) throw notFound("no_current_file", "There is no live file you can download");
    return streamDownload(reply, current.filePath, current.fileName);
  });

  // A template is downloadable if it belongs to this store or is global.
  app.get<{ Params: { code: string; id: string } }>("/api/stores/:code/templates/:id/download", member, async (request, reply) => {
    const { store, viewer } = await viewableStore(request, request.params.code);
    if (!abilities(viewer).downloadTemplates) throw switchedOff();
    const template = await db.templateFile.findFirst({
      where: { id: request.params.id, OR: [{ storeCode: null }, { storeCode: store.code }] },
    });
    if (!template) throw notFound("no_template", "This template isn't available");
    return streamDownload(reply, template.filePath, template.fileName || `template${path.extname(template.filePath)}`);
  });
}
