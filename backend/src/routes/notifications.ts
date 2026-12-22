import type { FastifyInstance } from "fastify";
import type { NotificationLog, Prisma } from "@prisma/client";
import { z } from "zod";
import type { RouteDeps } from "../deps.js";
import { badRequest } from "../lib/errors.js";

const PAGE_SIZE = 50;

const querySchema = z.object({
  search: z.string().trim().max(100).optional(),
  store: z.string().trim().max(16).optional(),
  kind: z.string().trim().max(40).optional(),
  status: z.enum(["waiting", "sent", "failed", "skipped"]).optional(),
  cursor: z.string().max(40).optional(),
});

const STATUS_FILTER = {
  waiting: ["QUEUED", "SENDING"],
  sent: ["SENT"],
  failed: ["FAILED"],
  skipped: ["SKIPPED"],
} as const;

const STATUS_NAME = { QUEUED: "waiting", SENDING: "waiting", SENT: "sent", FAILED: "failed", SKIPPED: "skipped" } as const;

function toDto(row: NotificationLog) {
  return {
    id: row.id,
    discordId: row.discordId,
    recipientName: row.recipientName,
    kind: row.kind,
    storeCode: row.storeCode,
    versionLabel: row.versionLabel,
    status: STATUS_NAME[row.status],
    title: row.title,
    message: row.message,
    fields: Array.isArray(row.fields) ? row.fields : [],
    url: row.url,
    detail: row.detail,
    attempts: row.attempts,
    createdAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
    canResend: row.status === "FAILED" && row.resentAt === null && row.title !== null,
    resentAt: row.resentAt?.toISOString() ?? null,
  };
}

/** The game owners' record of every DM: what it said, who it went to, and whether it arrived. */
export function registerNotificationRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, notifier } = deps;
  const admin = { preHandler: app.requireEffectiveAdmin };

  app.get("/api/admin/notifications", admin, async (request) => {
    const query = querySchema.parse(request.query);
    const where: Prisma.NotificationLogWhereInput = {
      ...(query.store ? { storeCode: query.store } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.status ? { status: { in: [...STATUS_FILTER[query.status]] } } : {}),
      ...(query.search
        ? { OR: [{ recipientName: { contains: query.search, mode: "insensitive" } }, { discordId: query.search }] }
        : {}),
    };
    const rows = await db.notificationLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, PAGE_SIZE);
    return { notifications: page.map(toDto), nextCursor: rows.length > PAGE_SIZE ? page.at(-1)!.id : null };
  });

  app.post<{ Params: { id: string } }>("/api/admin/notifications/:id/resend", admin, async (request, reply) => {
    const copy = await notifier.resend(request.params.id);
    if (!copy) throw badRequest("not_resendable", "Only a failed message that hasn't been sent again already can be resent");
    return reply.code(201).send({ notification: toDto(copy) });
  });
}
