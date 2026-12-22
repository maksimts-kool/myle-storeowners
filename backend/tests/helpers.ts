import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance, InjectOptions } from "fastify";

// The tests empty every table, so they only ever run against a database that
// was named for it, and never fall back to DATABASE_URL.
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to an empty throwaway Postgres database");
if (!/test/i.test(new URL(url).pathname)) throw new Error("The name of the TEST_DATABASE_URL database must contain \"test\"");
process.env.DATABASE_URL = url;

export const ADMIN = "10000000001";
export const OWNER = "20000000002";
export const NEW_OWNER = "30000000003";
export const MEMBER = "40000000004";

export interface SentDm {
  discordId: string;
  title: string;
  message: string;
  url?: string;
  buttonLabel?: string;
  fields?: { name: string; value: string }[];
}

/** Stands in for mylebot's internal endpoints. */
export class FakeBot {
  sent: SentDm[] = [];
  /** What /internal/notify answers. */
  reply: { status: number; body: object } = { status: 200, body: { status: "sent", recipientName: "Discord Name" } };
  online = true;
  private server: Server | null = null;
  url = "";

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => { raw += chunk; });
      req.on("end", () => {
        const answer = (status: number, body: object) => {
          res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
        };
        if (req.url === "/internal/notify") {
          if (this.reply.status === 200) this.sent.push(JSON.parse(raw) as SentDm);
          return answer(this.reply.status, this.reply.body);
        }
        if (req.url === "/internal/verified-members") {
          const members = [OWNER, NEW_OWNER, MEMBER].map((discordId) => ({ discordId, discordName: `Name ${discordId}`, robloxUsername: null }));
          return answer(200, { members: this.online ? members : [] });
        }
        return answer(200, { username: `Roblox${req.url!.split("/").at(-1)}` });
      });
    });
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as { port: number }).port}/internal/notify`;
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server!.close(resolve));
  }
}

export async function createPortal() {
  execFileSync("npx", ["prisma", "migrate", "deploy"], { stdio: "pipe", env: process.env });
  const { prisma } = await import("../src/db.js");
  const { loadConfig } = await import("../src/config.js");
  const { buildServer } = await import("../src/server.js");
  const bot = new FakeBot();
  await bot.start();
  const files = await mkdtemp(path.join(tmpdir(), "portal-test-"));
  const config = loadConfig({
    DATABASE_URL: url!,
    DISCORD_CLIENT_ID: "x",
    DISCORD_CLIENT_SECRET: "x",
    DISCORD_OAUTH_REDIRECT_URI: "https://mall.example/api/auth/callback",
    PUBLIC_BASE_URL: "https://mall.example/portal/",
    ADMIN_DISCORD_IDS: ADMIN,
    SESSION_SECRET: "a-test-secret-long-enough",
    BOT_NOTIFY_URL: bot.url,
    BOT_NOTIFY_SECRET: "secret",
    STORE_FILES_DIR: files,
    MAX_UPLOAD_BYTES: "1000",
  });
  const wipe = () => prisma.$executeRawUnsafe(
    'TRUNCATE "Store", "StoreVersion", "ShopNameProposal", "TemplateFile", "NotificationPreference", "NotificationLog", "GameOwner", "RolePermissions" CASCADE',
  );
  await wipe();
  const app: FastifyInstance = await buildServer(config, prisma);
  app.log.level = "silent";

  const as = (sub: string) => ({ session: app.jwt.sign({ sub, username: `user${sub}`, globalName: null, avatar: null }) });
  const call = async (who: string, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", target: string, payload?: object) => {
    const options: InjectOptions = { method, url: `/api${target}`, cookies: as(who), ...(payload ? { payload } : {}) };
    const response = await app.inject(options);
    return { status: response.statusCode, body: response.headers["content-type"]?.toString().includes("json") ? response.json() : response.body };
  };
  const upload = async (who: string, code: string, content = "file", fileName = "build.rbxl") => {
    const boundary = "----test";
    const payload = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: application/octet-stream\r\n\r\n${content}\r\n--${boundary}--\r\n`;
    const response = await app.inject({
      method: "POST",
      url: `/api/stores/${code}/versions`,
      cookies: as(who),
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    return { status: response.statusCode, body: response.json() };
  };

  return {
    app, bot, prisma, config, files, call, upload,
    async reset() {
      await settled(prisma);
      await wipe();
      await rm(files, { recursive: true, force: true });
      await mkdir(files);
      bot.sent = [];
      bot.online = true;
      bot.reply = { status: 200, body: { status: "sent", recipientName: "Discord Name" } };
    },
    async close() {
      await app.close();
      await bot.stop();
      await prisma.$disconnect();
      await rm(files, { recursive: true, force: true });
    },
  };
}

export type Portal = Awaited<ReturnType<typeof createPortal>>;

/** Waits until the background sender has nothing left that is due. */
export async function settled(prisma: Portal["prisma"]): Promise<void> {
  let quiet = 0;
  for (let i = 0; i < 200 && quiet < 3; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    const due = await prisma.notificationLog.count({
      where: { OR: [{ status: "SENDING" }, { status: "QUEUED", nextAttemptAt: { lte: new Date() } }] },
    });
    quiet = due === 0 ? quiet + 1 : 0;
  }
}
