import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { after, before, beforeEach, describe, it } from "node:test";
import { ADMIN, MEMBER, NEW_OWNER, OWNER, createPortal, settled, type Portal } from "./helpers.js";

let p: Portal;
before(async () => { p = await createPortal(); });
after(async () => { await p.close(); });
beforeEach(async () => {
  await p.reset();
  await p.prisma.store.create({
    data: { code: "A1", floor: 1, displayName: "Store A1", status: "OPEN", ownerDiscordId: OWNER, ownerDisplayName: "Owner", signVersion: 5, startingVersion: 5 },
  });
});

const review = (id: string, action: string, body: object = {}) => p.call(ADMIN, "POST", `/admin/stores/A1/versions/${id}/${action}`, body);
const statuses = async () => Object.fromEntries(
  (await p.prisma.storeVersion.findMany({ orderBy: { versionNumber: "asc" } })).map((v) => [`v${v.versionNumber}`, v.status]),
);
const uploaded = async (who = OWNER) => {
  const result = await p.upload(who, "A1");
  assert.equal(result.status, 201);
  return result.body.version as { id: string; label: string };
};

describe("versions", () => {
  it("numbers uploads after the version on the sign", async () => {
    assert.equal((await uploaded()).label, "A1-v6");
    assert.equal((await p.call(MEMBER, "GET", "/stores/A1")).body.store.liveLabel, "A1-v5");
  });

  it("lets a new upload replace the one waiting, but not an approved one", async () => {
    const first = await uploaded();
    assert.equal((await review(first.id, "approve")).status, 200);
    await uploaded();
    await uploaded();
    assert.deepEqual(await statuses(), { v6: "APPROVED", v7: "REPLACED", v8: "PENDING" });
  });

  it("gives simultaneous uploads their own numbers", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => p.upload(OWNER, "A1")));
    assert.deepEqual(results.map((r) => r.status), [201, 201, 201, 201, 201]);
    assert.equal(new Set(results.map((r) => r.body.version.label)).size, 5);
    assert.equal(await p.prisma.storeVersion.count({ where: { status: "PENDING" } }), 1);
  });

  it("leaves nothing behind when an upload is refused", async () => {
    assert.equal((await p.upload(OWNER, "A1", "x".repeat(2000))).status, 413);
    assert.equal((await p.upload(OWNER, "A1", "x", "virus.exe")).status, 400);
    assert.equal(await p.prisma.storeVersion.count(), 0);
    const left = (await readdir(p.files, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
    assert.deepEqual(left, []);
  });

  it("publishes, replaces older files, and rolls back", async () => {
    const a = await uploaded();
    await review(a.id, "approve");
    const c = await uploaded();
    assert.equal((await review(c.id, "publish")).status, 200);
    assert.deepEqual(await statuses(), { v6: "SUPERSEDED", v7: "PUBLISHED" });
    assert.equal((await review(a.id, "publish")).status, 200);
    assert.deepEqual(await statuses(), { v6: "PUBLISHED", v7: "SUPERSEDED" });
    const store = (await p.call(OWNER, "GET", "/stores/A1")).body.store;
    assert.equal(store.liveLabel, "A1-v6");
    assert.equal((await uploaded()).label, "A1-v8");
  });

  it("never lets a declined, replaced or live file be reviewed again", async () => {
    const declined = await uploaded();
    await review(declined.id, "decline", { reviewNote: "Too big" });
    assert.equal((await review(declined.id, "publish")).status, 400);
    const replaced = await uploaded();
    const live = await uploaded();
    assert.equal((await review(replaced.id, "approve")).status, 400);
    await review(live.id, "publish");
    assert.equal((await review(live.id, "decline")).status, 400);
    assert.equal((await p.call(OWNER, "GET", `/stores/A1/versions/${declined.id}/download`)).status, 404);
  });

  it("corrects the live version's number, but never onto another file's", async () => {
    const a = await uploaded();
    await review(a.id, "publish");
    const b = await uploaded();
    await review(b.id, "publish");
    assert.equal((await p.call(ADMIN, "PATCH", "/admin/stores/A1", { versionNumber: 6 })).status, 409);
    const fixed = await p.call(ADMIN, "PATCH", "/admin/stores/A1", { versionNumber: 20 });
    assert.equal(fixed.body.store.liveLabel, "A1-v20");
    assert.equal(fixed.body.store.currentVersion.label, "A1-v20");
    assert.equal((await uploaded()).label, "A1-v21");
  });
});

describe("who sees what", () => {
  it("keeps review progress, files and history from members", async () => {
    const v = await uploaded();
    const { store } = (await p.call(MEMBER, "GET", "/stores/A1")).body;
    assert.equal(store.state, "live");
    assert.deepEqual([store.versions, store.templates, store.nameProposal], [[], [], null]);
    assert.equal((await p.call(MEMBER, "GET", `/stores/A1/versions/${v.id}/download`)).status, 403);
    assert.equal((await p.upload(MEMBER, "A1")).status, 403);
    assert.equal((await p.call(OWNER, "GET", "/stores/A1")).body.store.state, "review");
  });

  it("refuses every admin route to owners and strangers", async () => {
    const v = await uploaded();
    for (const [method, target] of [
      ["GET", "/admin/review"], ["GET", "/admin/notifications"], ["GET", "/admin/templates"], ["GET", "/admin/verified-members"],
      ["POST", "/admin/stores"], ["PATCH", "/admin/stores/A1"], ["DELETE", "/admin/stores/A1"],
      ["POST", `/admin/stores/A1/versions/${v.id}/publish`], ["POST", "/admin/names/x/approve"], ["GET", "/admin/people"], ["PUT", `/admin/people/${OWNER}/game-owner`],
      ["DELETE", `/admin/people/${ADMIN}/game-owner`], ["GET", "/admin/permissions"], ["PATCH", "/admin/permissions"], ["POST", "/admin/notifications/x/resend"],
    ] as const) {
      assert.equal((await p.call(OWNER, method, target)).status, 403, `${method} ${target}`);
      assert.equal((await p.app.inject({ method, url: `/api${target}` })).statusCode, 401, `${method} ${target}`);
    }
  });

  it("hides a hidden store from everyone but game owners", async () => {
    await p.prisma.store.create({ data: { code: "A4", floor: 1, displayName: "Store A4", status: "CLOSED", hidden: true } });
    assert.deepEqual((await p.call(MEMBER, "GET", "/stores")).body.stores.map((s: { code: string }) => s.code), ["A1"]);
    assert.equal((await p.call(MEMBER, "GET", "/stores/A4")).status, 404);
    assert.equal((await p.call(ADMIN, "GET", "/stores/A4")).status, 200);
  });

  it("does not offer the election or debug routes", async () => {
    assert.equal((await p.call(ADMIN, "GET", "/applications/elections")).status, 404);
    assert.equal((await p.call(ADMIN, "POST", "/admin/debug-role", { role: "MEMBER" })).status, 404);
  });
});

describe("handover", () => {
  it("is a fresh start for the new owner", async () => {
    const old = await uploaded();
    await review(old.id, "publish");
    const waiting = await uploaded();
    await p.call(OWNER, "POST", "/stores/A1/name", { name: "Old idea" });
    assert.equal((await p.call(ADMIN, "PATCH", "/admin/stores/A1", { ownerDiscordId: NEW_OWNER })).status, 200);

    const { store } = (await p.call(NEW_OWNER, "GET", "/stores/A1")).body;
    assert.deepEqual([store.isOwner, store.versions, store.canDownloadCurrent, store.nameProposal], [true, [], false, null]);
    assert.equal(store.liveLabel, "A1-v6");
    assert.equal((await p.call(NEW_OWNER, "GET", "/stores/A1/current/download")).status, 404);
    assert.equal((await p.call(NEW_OWNER, "GET", `/stores/A1/versions/${old.id}/download`)).status, 404);
    assert.equal((await p.call(OWNER, "GET", `/stores/A1/versions/${old.id}/download`)).status, 403);

    const queue = (await p.call(ADMIN, "GET", "/admin/review")).body;
    assert.deepEqual(queue.names, []);
    assert.deepEqual(queue.versions.map((v: { id: string; fromPreviousOwner: boolean }) => [v.id, v.fromPreviousOwner]), [[waiting.id, true]]);

    const mine = await uploaded(NEW_OWNER);
    assert.equal((await p.call(NEW_OWNER, "GET", `/stores/A1/versions/${mine.id}/download`)).status, 200);
  });

  it("does not limit owners from before handovers were tracked", async () => {
    const v = await uploaded();
    await p.prisma.storeVersion.update({ where: { id: v.id }, data: { uploadedByDiscordId: "999999", createdAt: new Date("2020-01-01") } });
    assert.equal((await p.call(OWNER, "GET", "/stores/A1")).body.store.versions.length, 1);
  });

  it("keeps owner and status in agreement", async () => {
    assert.equal((await p.call(ADMIN, "PATCH", "/admin/stores/A1", { ownerDiscordId: null })).body.store.status, "VACANT");
    assert.equal((await p.call(ADMIN, "PATCH", "/admin/stores/A1", { ownerDiscordId: NEW_OWNER })).body.store.status, "OPEN");
    assert.equal((await p.call(ADMIN, "PATCH", "/admin/stores/A1", { status: "VACANT" })).status, 400);
    assert.equal((await p.call(ADMIN, "PATCH", "/admin/stores/A1", { ownerDiscordId: "77777777" })).status, 400);
  });
});

describe("when the bot is away", () => {
  it("says so instead of calling people unverified, and keeps stores editable", async () => {
    p.bot.online = false;
    const refused = await p.call(ADMIN, "PATCH", "/admin/stores/A1", { ownerDiscordId: NEW_OWNER });
    assert.deepEqual([refused.status, refused.body.error], [503, "bot_unavailable"]);
    assert.equal((await p.call(ADMIN, "GET", "/admin/verified-members")).status, 503);
    assert.equal((await p.call(ADMIN, "PATCH", "/admin/stores/A1", { ownerDiscordId: OWNER, status: "CLOSED" })).status, 200);
  });
});

describe("shop names", () => {
  it("shows a name only once approved, and tells the owner why not", async () => {
    await p.call(OWNER, "POST", "/stores/A1/name", { name: "First" });
    await p.call(OWNER, "POST", "/stores/A1/name", { name: "Lino book" });
    let { names } = (await p.call(ADMIN, "GET", "/admin/review")).body;
    assert.deepEqual(names.map((n: { name: string }) => n.name), ["Lino book"]);
    assert.equal((await p.call(MEMBER, "GET", "/stores/A1")).body.store.shopName, null);
    assert.equal((await p.call(ADMIN, "POST", `/admin/names/${names[0].id}/decline`, { reviewNote: "Taken" })).status, 200);
    assert.deepEqual((await p.call(OWNER, "GET", "/stores/A1")).body.store.nameProposal.reviewNote, "Taken");

    await p.call(OWNER, "POST", "/stores/A1/name", { name: "Lino books" });
    ({ names } = (await p.call(ADMIN, "GET", "/admin/review")).body);
    assert.equal((await p.call(ADMIN, "POST", `/admin/names/${names[0].id}/approve`)).status, 200);
    assert.equal((await p.call(ADMIN, "POST", `/admin/names/${names[0].id}/approve`)).status, 400);
    assert.equal((await p.call(MEMBER, "GET", "/stores/A1")).body.store.shopName, "Lino books");
    assert.equal((await p.call(MEMBER, "POST", "/stores/A1/name", { name: "Mine now" })).status, 403);
  });
});

describe("retention", () => {
  it("counts 12 months from when a version ended, and never touches live or waiting files", async () => {
    const { purgeExpiredNotifications, purgeExpiredVersions } = await import("../src/services/retention.js");
    const now = new Date("2027-01-02T00:00:00Z");
    const row = (versionNumber: number, status: "PENDING" | "APPROVED" | "PUBLISHED" | "SUPERSEDED" | "DECLINED" | "REPLACED", endedAt: string | null) => ({
      storeCode: "A1", versionNumber, status, fileName: "f.rbxl", filePath: "", fileSize: 1n, uploadedByDiscordId: OWNER,
      createdAt: new Date("2020-01-01"), endedAt: endedAt ? new Date(endedAt) : null,
    });
    await p.prisma.storeVersion.createMany({ data: [
      row(1, "SUPERSEDED", "2026-01-01"), row(2, "DECLINED", "2025-06-01"), row(3, "REPLACED", "2026-01-01"),
      row(4, "SUPERSEDED", "2026-12-31"), row(5, "DECLINED", "2026-01-03"),
      row(6, "PUBLISHED", null), row(7, "APPROVED", null), row(8, "PENDING", null),
    ] });
    assert.equal(await purgeExpiredVersions(p.prisma, undefined, now), 3);
    assert.deepEqual(Object.keys(await statuses()), ["v4", "v5", "v6", "v7", "v8"]);

    await p.prisma.notificationLog.createMany({ data: [
      { discordId: "1", kind: "x", status: "SENT", createdAt: new Date("2025-12-01") },
      { discordId: "1", kind: "x", status: "SENT", createdAt: new Date("2026-02-01") },
    ] });
    assert.equal(await purgeExpiredNotifications(p.prisma, now), 1);
  });
});

describe("notifications", () => {
  const log = async (query = "") => (await p.call(ADMIN, "GET", `/admin/notifications${query}`)).body.notifications;

  it("logs exactly what the bot was asked to send, and to whom", async () => {
    const v = await uploaded();
    await settled(p.prisma);
    await review(v.id, "decline", { reviewNote: "Walls overlap" });
    await settled(p.prisma);

    const [declined] = await log("?kind=submission_declined");
    const dm = p.bot.sent.find((s) => s.title === "A1-v6 was declined")!;
    assert.equal(dm.discordId, OWNER);
    assert.equal(dm.url, "https://mall.example/portal/stores/A1");
    assert.equal(dm.buttonLabel, "Open in portal");
    assert.deepEqual([declined.title, declined.message, declined.fields], [dm.title, dm.message, dm.fields]);
    assert.deepEqual([declined.status, declined.recipientName, declined.versionLabel], ["sent", "Discord Name", "A1-v6"]);
    assert.ok(dm.fields!.some((f) => f.name === "Reason" && f.value === "Walls overlap"));

    const forAdmin = p.bot.sent.find((s) => s.discordId === ADMIN)!;
    assert.match(forAdmin.message, new RegExp(`^Roblox${OWNER} uploaded`));
    assert.equal(forAdmin.url, "https://mall.example/portal/admin/review");
  });

  it("records a DM somebody turned off as skipped, and sends nothing", async () => {
    await p.call(OWNER, "PATCH", "/settings/notifications", { submissionReceived: false });
    await uploaded();
    await settled(p.prisma);
    assert.equal(p.bot.sent.filter((s) => s.discordId === OWNER).length, 0);
    assert.deepEqual((await log("?status=skipped")).map((n: { kind: string }) => n.kind), ["submission_received"]);
  });

  it("gives up on closed DMs, and can send them again once", async () => {
    p.bot.reply = { status: 422, body: { error: "dms_closed", recipientName: "Shy" } };
    await p.call(ADMIN, "PATCH", "/admin/stores/A1", { ownerDiscordId: null });
    await settled(p.prisma);
    const [failed] = await log("?status=failed");
    assert.deepEqual([failed.detail, failed.recipientName, failed.canResend], ["dms_closed", "Shy", true]);

    p.bot.reply = { status: 200, body: { status: "sent" } };
    assert.equal((await p.call(ADMIN, "POST", `/admin/notifications/${failed.id}/resend`)).status, 201);
    assert.equal((await p.call(ADMIN, "POST", `/admin/notifications/${failed.id}/resend`)).status, 400);
    await settled(p.prisma);
    assert.equal(p.bot.sent[0]!.title, failed.title);
    assert.deepEqual((await log()).map((n: { status: string }) => n.status), ["sent", "failed"]);
  });

  it("keeps a DM for later while Discord is away", async () => {
    p.bot.reply = { status: 503, body: { error: "discord_not_ready" } };
    await p.call(ADMIN, "PATCH", "/admin/stores/A1", { ownerDiscordId: null });
    await settled(p.prisma);
    const [waiting] = await log();
    assert.deepEqual([waiting.status, waiting.detail, waiting.attempts], ["waiting", "discord_not_ready", 1]);

    p.bot.reply = { status: 200, body: { status: "sent" } };
    await p.prisma.notificationLog.updateMany({ data: { status: "SENDING", nextAttemptAt: new Date() } });
    const { Notifier } = await import("../src/services/notifier.js");
    const { RobloxIdentityService } = await import("../src/services/roblox-identity.js");
    const restarted = new Notifier(p.prisma, p.config, p.app.log, new RobloxIdentityService(p.config, p.app.log));
    await restarted.start();
    await settled(p.prisma);
    await restarted.stop();
    assert.equal((await log())[0].status, "sent");
    assert.equal(p.bot.sent.length, 1);
  });

  it("pages and searches the log", async () => {
    await p.prisma.notificationLog.createMany({ data: Array.from({ length: 60 }, (_, i) => ({
      discordId: "555555", recipientName: i === 0 ? "Lino" : "Other", kind: "store_assigned", status: "SENT" as const,
    })) });
    const first = (await p.call(ADMIN, "GET", "/admin/notifications")).body;
    const second = (await p.call(ADMIN, "GET", `/admin/notifications?cursor=${first.nextCursor}`)).body;
    assert.equal(new Set([...first.notifications, ...second.notifications].map((n: { id: string }) => n.id)).size, 60);
    assert.equal(second.nextCursor, null);
    assert.equal((await log("?search=lino")).length, 1);
  });
});

describe("people", () => {
  const people = async () => (await p.call(ADMIN, "GET", "/admin/people")).body as { people: { discordId: string; role: string; fixed: boolean; verified: boolean | null; storeCodes: string[] }[]; botAvailable: boolean };
  const person = async (id: string) => (await people()).people.find((one) => one.discordId === id);

  it("lists everyone once, with their role and stores", async () => {
    const { people: all } = await people();
    assert.deepEqual(all.map((one) => [one.discordId, one.role, one.storeCodes]).slice(0, 2), [[ADMIN, "game_owner", []], [OWNER, "store_owner", ["A1"]]]);
    assert.equal(new Set(all.map((one) => one.discordId)).size, 4);
  });

  it("still lists who matters while the bot is away", async () => {
    p.bot.online = false;
    const { people: all, botAvailable } = await people();
    assert.equal(botAvailable, false);
    assert.deepEqual(all.map((one) => [one.discordId, one.verified]), [[ADMIN, null], [OWNER, null]]);
  });

  it("gives and takes the game owner role at once, without a new login", async () => {
    assert.equal((await p.call(MEMBER, "GET", "/admin/review")).status, 403);
    assert.equal((await p.call(ADMIN, "PUT", `/admin/people/${MEMBER}/game-owner`)).status, 200);
    assert.equal((await person(MEMBER))?.role, "game_owner");
    assert.equal((await p.call(MEMBER, "GET", "/admin/review")).status, 200);
    assert.equal((await p.call(MEMBER, "GET", "/auth/me")).body.role, "game_owner");
    assert.equal((await p.call(ADMIN, "DELETE", `/admin/people/${MEMBER}/game-owner`)).status, 200);
    assert.equal((await p.call(MEMBER, "GET", "/admin/review")).status, 403);
  });

  it("asks new game owners to review too", async () => {
    await p.call(ADMIN, "PUT", `/admin/people/${MEMBER}/game-owner`);
    await uploaded();
    await settled(p.prisma);
    assert.deepEqual(p.bot.sent.filter((dm) => dm.title.includes("needs your review")).map((dm) => dm.discordId).sort(), [ADMIN, MEMBER]);
  });

  it("can't remove the last way in, or promote a stranger", async () => {
    await p.call(ADMIN, "PUT", `/admin/people/${MEMBER}/game-owner`);
    assert.equal((await p.call(MEMBER, "DELETE", `/admin/people/${ADMIN}/game-owner`)).body.error, "fixed_game_owner");
    assert.equal((await p.call(MEMBER, "DELETE", `/admin/people/${MEMBER}/game-owner`)).body.error, "own_role");
    assert.equal((await p.call(ADMIN, "PUT", "/admin/people/99999999/game-owner")).status, 400);
  });
});

describe("permissions", () => {
  const set = async (changes: object) => assert.equal((await p.call(ADMIN, "PATCH", "/admin/permissions", changes)).status, 200);
  const store = async (who: string) => (await p.call(who, "GET", "/stores/A1")).body.store;

  it("changes only what was sent, and refuses anything unknown", async () => {
    await set({ ownerUpload: false });
    await set({ memberDownload: true });
    const { permissions } = (await p.call(ADMIN, "GET", "/admin/permissions")).body;
    assert.deepEqual([permissions.ownerUpload, permissions.memberDownload, permissions.ownerHistory], [false, true, true]);
    assert.equal((await p.call(ADMIN, "PATCH", "/admin/permissions", { gameOwner: true })).status, 400);
    assert.equal((await p.call(ADMIN, "PATCH", "/admin/permissions", { ownerUpload: "yes" })).status, 400);
  });

  it("stops store owners from doing what is off, never game owners", async () => {
    const v = await uploaded();
    await review(v.id, "publish");
    await set({ ownerUpload: false, ownerDownload: false, ownerSuggestName: false, ownerTemplates: false });
    assert.equal((await p.upload(OWNER, "A1")).status, 403);
    assert.equal((await p.call(OWNER, "GET", `/stores/A1/versions/${v.id}/download`)).status, 403);
    assert.equal((await p.call(OWNER, "GET", "/stores/A1/current/download")).status, 403);
    assert.equal((await p.call(OWNER, "POST", "/stores/A1/name", { name: "Nope" })).status, 403);
    assert.equal((await p.call(OWNER, "GET", "/stores/A1/templates/x/download")).status, 403);
    const own = await store(OWNER);
    assert.deepEqual([own.can, own.canDownloadCurrent], [{ upload: false, downloadFiles: false, suggestName: false, downloadTemplates: false }, false]);
    assert.equal((await p.upload(ADMIN, "A1")).status, 201);
    assert.equal((await p.call(ADMIN, "GET", `/stores/A1/versions/${v.id}/download`)).status, 200);
  });

  it("keeps the current state visible to an owner without the history", async () => {
    const first = await uploaded();
    await review(first.id, "publish");
    const second = await uploaded();
    await review(second.id, "publish");
    const third = await uploaded();
    await set({ ownerHistory: false });
    assert.deepEqual((await store(OWNER)).versions.map((v: { label: string }) => v.label), ["A1-v8", "A1-v7"]);
    assert.equal((await p.call(OWNER, "GET", `/stores/A1/versions/${first.id}/download`)).status, 404);
    await review(third.id, "decline");
    assert.equal((await store(OWNER)).state, "declined");
  });

  it("hides from members what is off, but not from the owner", async () => {
    await p.prisma.store.update({ where: { code: "A1" }, data: { room: { width: 40, depth: 30, doorOffset: 10, windows: [] } } });
    const v = await uploaded();
    await review(v.id, "publish");
    assert.ok((await store(MEMBER)).room && (await store(MEMBER)).currentVersion);
    await set({ memberOwners: false, memberFileDetails: false, memberRooms: false });
    const seen = await store(MEMBER);
    assert.deepEqual([seen.ownerDiscordId, seen.ownerDisplayName, seen.ownerHidden, seen.currentVersion, seen.room], [null, null, true, null, null]);
    assert.equal(seen.liveLabel, "A1-v6");
    const own = await store(OWNER);
    assert.ok(own.ownerDiscordId && own.currentVersion && own.room);
  });

  it("lets members download the live file only when it is on, and never anything else", async () => {
    const v = await uploaded();
    await review(v.id, "publish");
    const waiting = await uploaded();
    assert.equal((await p.call(MEMBER, "GET", "/stores/A1/current/download")).status, 403);
    await set({ memberDownload: true });
    assert.equal((await p.call(MEMBER, "GET", "/stores/A1/current/download")).status, 200);
    assert.equal((await store(MEMBER)).canDownloadCurrent, true);
    assert.equal((await p.call(MEMBER, "GET", `/stores/A1/versions/${waiting.id}/download`)).status, 403);
    assert.equal((await p.upload(MEMBER, "A1")).status, 403);
  });
});
