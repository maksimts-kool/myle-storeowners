import type { FastifyBaseLogger } from "fastify";
import type { VersionStatus } from "@prisma/client";
import type { Config } from "../config.js";
import type { prisma as database } from "../db.js";
import { deleteAbandonedUploads, deleteFile } from "./file-storage.js";

type Db = typeof database;

/**
 * Finished records only. A live file or a submission still moving through review
 * is not history yet, so retention never touches PENDING, APPROVED or PUBLISHED.
 */
const PURGEABLE: VersionStatus[] = ["DECLINED", "SUPERSEDED", "REPLACED"];

/** History is kept for 12 months. */
export function retentionCutoff(now: Date = new Date()): Date {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  return cutoff;
}

/**
 * Deletes versions that were declined or replaced more than 12 months ago — the
 * row and its file. The clock starts at `endedAt`, not at the upload: a build
 * that was live for two years is still there to roll back to after it is
 * replaced. Returns how many were removed.
 */
export async function purgeExpiredVersions(db: Db, log?: FastifyBaseLogger, now: Date = new Date()): Promise<number> {
  const expired = { endedAt: { lt: retentionCutoff(now) }, status: { in: PURGEABLE } };
  const versions = await db.storeVersion.findMany({
    where: expired,
    select: { id: true, storeCode: true, versionNumber: true, filePath: true },
  });

  let removed = 0;
  for (const version of versions) {
    try {
      // The row goes first: a stored path that outlives its row is a stray file,
      // while a row that outlives its file is a broken download. The condition is
      // repeated because it may have been published again since it was selected.
      const deleted = await db.storeVersion.deleteMany({ where: { id: version.id, ...expired } });
      if (deleted.count === 0) continue;
      if (version.filePath) await deleteFile(version.filePath);
      removed += 1;
    } catch (error) {
      log?.error(
        { operation: "history_purge", storeCode: version.storeCode, versionNumber: version.versionNumber, error },
        "Could not purge an expired store version",
      );
    }
  }
  if (removed > 0) log?.info({ operation: "history_purge", removed }, "Purged expired version history");
  return removed;
}

/** The notification log is kept as long as version history. */
export async function purgeExpiredNotifications(db: Db, now: Date = new Date()): Promise<number> {
  const deleted = await db.notificationLog.deleteMany({
    where: { createdAt: { lt: retentionCutoff(now) }, status: { notIn: ["QUEUED", "SENDING"] } },
  });
  return deleted.count;
}

/** Runs the clean-up on a timer for the lifetime of the process. */
export function startRetention(db: Db, config: Config, log: FastifyBaseLogger, intervalMs = 6 * 60 * 60 * 1000): () => void {
  let running = false;
  const tick = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      await purgeExpiredVersions(db, log);
      await purgeExpiredNotifications(db);
      await deleteAbandonedUploads(config);
    } catch (error) {
      log.error({ operation: "retention", error }, "Retention pass failed");
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
