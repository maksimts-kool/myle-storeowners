import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { RouteDeps } from "../deps.js";

/** The user-facing notification switches. All are on until someone turns them off. */
const prefsSchema = z
  .object({
    submissionReceived: z.boolean(),
    submissionApproved: z.boolean(),
    submissionDeclined: z.boolean(),
    submissionPublished: z.boolean(),
    storeAssigned: z.boolean(),
    storeRemoved: z.boolean(),
    nameApproved: z.boolean(),
    nameDeclined: z.boolean(),
    reviewNeeded: z.boolean(),
    nameReviewNeeded: z.boolean(),
  })
  .partial();

export type NotificationPrefs = Record<keyof z.infer<typeof prefsSchema>, boolean>;

const DEFAULT_PREFS: NotificationPrefs = {
  submissionReceived: true,
  submissionApproved: true,
  submissionDeclined: true,
  submissionPublished: true,
  storeAssigned: true,
  storeRemoved: true,
  nameApproved: true,
  nameDeclined: true,
  reviewNeeded: true,
  nameReviewNeeded: true,
};

export function registerSettingsRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db } = deps;

  // Current user's notification preferences (defaults when never saved).
  app.get("/api/settings/notifications", { preHandler: app.authenticate }, async (request) => {
    const pref = await db.notificationPreference.findUnique({ where: { discordId: request.user.sub } });
    const { discordId: _d, updatedAt: _u, ...flags } = pref ?? {};
    return { notifications: { ...DEFAULT_PREFS, ...flags } };
  });

  // Update (upsert) the current user's notification preferences.
  app.patch("/api/settings/notifications", { preHandler: app.authenticate }, async (request) => {
    const input = prefsSchema.parse(request.body);
    // Drop keys the client omitted so create fills them from defaults and update
    // only touches what changed (no explicit `undefined`, which strict TS rejects).
    const changes = Object.fromEntries(
      Object.entries(input).filter(([, v]) => v !== undefined),
    ) as Partial<NotificationPrefs>;
    const pref = await db.notificationPreference.upsert({
      where: { discordId: request.user.sub },
      create: { discordId: request.user.sub, ...DEFAULT_PREFS, ...changes },
      update: changes,
    });
    const { discordId: _d, updatedAt: _u, ...flags } = pref;
    return { notifications: flags };
  });
}
