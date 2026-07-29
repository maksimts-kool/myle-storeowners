import type { FastifyBaseLogger } from "fastify";
import type { VersionStatus } from "@prisma/client";
import type { prisma as database } from "../db.js";
import { deleteFile } from "./file-storage.js";

type Db = typeof database;

/**
 * Finished records only. A live file or a submission still moving through review
 * is not history yet, and dropping either would break the store rather than trim
 * its past, so retention never touches PENDING, APPROVED or PUBLISHED rows.
 */
const PURGEABLE: VersionStatus[] = ["DECLINED", "SUPERSEDED"];

/**
 * Start of the calendar year that history is kept for. UTC, so the boundary
 * cannot drift with a container's local timezone.
 */
export function retentionCutoff(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
}

/**
 * Version history is kept for the current calendar year (January–December).
 * Every finished entry created before this year's 1 January is deleted — the row
 * and, if it still has one, its file on disk. Returns how many were removed.
 */
export async function purgeExpiredVersions(db: Db, log?: FastifyBaseLogger, now: Date = new Date()): Promise<number> {
  const cutoff = retentionCutoff(now);
  const expired = await db.storeVersion.findMany({
    where: { createdAt: { lt: cutoff }, status: { in: PURGEABLE } },
    select: { id: true, storeCode: true, versionNumber: true, filePath: true },
  });

  let removed = 0;
  for (const version of expired) {
    try {
      // The row goes first: a stored path that outlives its row is a stray file,
      // while a row that outlives its file is a broken download.
      await db.storeVersion.delete({ where: { id: version.id } });
      if (version.filePath) await deleteFile(version.filePath);
      removed += 1;
    } catch (error) {
      log?.error(
        { operation: "history_purge", storeCode: version.storeCode, versionNumber: version.versionNumber, error },
        "Could not purge an expired store version",
      );
    }
  }

  if (removed > 0) {
    log?.info({ operation: "history_purge", removed, cutoff: cutoff.toISOString() }, "Purged expired version history");
  }
  return removed;
}

/** Runs purgeExpiredVersions on a timer for the lifetime of the process. */
export function startHistoryRetention(db: Db, log: FastifyBaseLogger, intervalMs = 6 * 60 * 60 * 1000): () => void {
  let running = false;
  const tick = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      await purgeExpiredVersions(db, log);
    } catch (error) {
      log.error({ operation: "history_purge", error }, "History retention pass failed");
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
