-- Portal redesign: elections are removed for good, versions are named "A1-v5",
-- owners can propose shop names, and every DM is logged as it was worded.
--
-- This drops every election, application and vote. It runs as one transaction:
-- if any statement fails, nothing is changed.

-- ---------------------------------------------------------------------------
-- Elections
-- ---------------------------------------------------------------------------

DROP TABLE "ElectionVote";
DROP TABLE "ElectionStore";
DROP TABLE "StoreApplication";
DROP TABLE "Election";
DROP TABLE "ElectionApplicationLock";
DROP TYPE "ApplicationStatus";
DROP TYPE "ElectionStatus";

-- A store that was being contested has no owner, so it becomes VACANT.
CREATE TYPE "StoreStatus_new" AS ENUM ('OPEN', 'CLOSED', 'VACANT');
ALTER TABLE "Store" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Store" ALTER COLUMN "status" TYPE "StoreStatus_new"
  USING (CASE WHEN "status"::text = 'ELECTION' THEN 'VACANT' ELSE "status"::text END::"StoreStatus_new");
DROP TYPE "StoreStatus";
ALTER TYPE "StoreStatus_new" RENAME TO "StoreStatus";
ALTER TABLE "Store" ALTER COLUMN "status" SET DEFAULT 'VACANT';
-- From now on a store is VACANT exactly when an open one would have no owner.
UPDATE "Store" SET "status" = 'VACANT' WHERE "status" = 'OPEN' AND "ownerDiscordId" IS NULL;
UPDATE "Store" SET "status" = 'OPEN' WHERE "status" = 'VACANT' AND "ownerDiscordId" IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Stores and version numbers
-- ---------------------------------------------------------------------------

ALTER TABLE "Store"
  ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "ownerSince" TIMESTAMP(3), -- stays null for current owners: they keep their whole history
  ADD COLUMN "signVersion" INTEGER;

-- The number inside "A1.005.211024" is what the in-game sign shows. 000 means
-- the store has never had a build.
UPDATE "Store"
SET "signVersion" = NULLIF(substring("storeIdentifier" from '^[^.]+\.(\d{1,3})\.\d{6}$')::int, 0);

UPDATE "Store" SET "startingVersion" = GREATEST("startingVersion", COALESCE("signVersion", 0));

-- A game owner may have corrected the sign after publishing. The sign wins, so
-- the live file takes its number — unless another upload already has it.
UPDATE "StoreVersion" v
SET "versionNumber" = s."signVersion"
FROM "Store" s
WHERE v."storeCode" = s."code"
  AND v."status" = 'PUBLISHED'
  AND s."signVersion" IS NOT NULL
  AND v."versionNumber" <> s."signVersion"
  AND NOT EXISTS (
    SELECT 1 FROM "StoreVersion" o
    WHERE o."storeCode" = v."storeCode" AND o."versionNumber" = s."signVersion"
  );

ALTER TABLE "Store" DROP COLUMN "storeIdentifier";

-- A4 is the cargo bay now and A6 is the game owner's own store: both are
-- landmarks on the map. Their data stays, visible to game owners only.
UPDATE "Store" SET "hidden" = true WHERE "code" IN ('A4', 'A6');

-- ---------------------------------------------------------------------------
-- Versions
-- ---------------------------------------------------------------------------

ALTER TYPE "VersionStatus" ADD VALUE 'REPLACED';

ALTER TABLE "StoreVersion"
  ADD COLUMN "uploadedByName" TEXT,
  ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "endedAt" TIMESTAMP(3);

-- Uploads that died half way left a row with no file behind.
DELETE FROM "StoreVersion" WHERE "status" IN ('PENDING', 'APPROVED') AND "filePath" = '';

-- The exact moments were never stored. The last change to the row is the
-- closest there is.
UPDATE "StoreVersion" SET "publishedAt" = "updatedAt" WHERE "status" = 'PUBLISHED';
UPDATE "StoreVersion" SET "endedAt" = "updatedAt" WHERE "status" IN ('DECLINED', 'SUPERSEDED');

CREATE INDEX "StoreVersion_endedAt_idx" ON "StoreVersion"("endedAt");

-- ---------------------------------------------------------------------------
-- Shop names
-- ---------------------------------------------------------------------------

CREATE TYPE "ShopNameStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'REPLACED');

CREATE TABLE "ShopNameProposal" (
    "id" TEXT NOT NULL,
    "storeCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ShopNameStatus" NOT NULL DEFAULT 'PENDING',
    "proposedByDiscordId" TEXT NOT NULL,
    "proposedByName" TEXT,
    "reviewNote" TEXT,
    "reviewedByDiscordId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopNameProposal_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ShopNameProposal_storeCode_createdAt_idx" ON "ShopNameProposal"("storeCode", "createdAt");
CREATE INDEX "ShopNameProposal_status_idx" ON "ShopNameProposal"("status");
ALTER TABLE "ShopNameProposal" ADD CONSTRAINT "ShopNameProposal_storeCode_fkey"
  FOREIGN KEY ("storeCode") REFERENCES "Store"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------

ALTER TABLE "NotificationPreference"
  DROP COLUMN "applicationApplied",
  DROP COLUMN "applicationSelected",
  DROP COLUMN "applicationNotSelected",
  DROP COLUMN "applicationRemoved",
  ADD COLUMN "storeAssigned" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "storeRemoved" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "nameApproved" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "nameDeclined" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "nameReviewNeeded" BOOLEAN NOT NULL DEFAULT true;

CREATE TYPE "NotificationStatus" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'FAILED', 'SKIPPED');

ALTER TABLE "NotificationLog"
  ADD COLUMN "recipientName" TEXT,
  ADD COLUMN "versionLabel" TEXT,
  ADD COLUMN "status" "NotificationStatus" NOT NULL DEFAULT 'QUEUED',
  ADD COLUMN "title" TEXT,
  ADD COLUMN "message" TEXT,
  ADD COLUMN "fields" JSONB,
  ADD COLUMN "color" INTEGER,
  ADD COLUMN "url" TEXT,
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "sentAt" TIMESTAMP(3),
  ADD COLUMN "resentAt" TIMESTAMP(3);

-- Every old row is settled. None may be left QUEUED, or it would be sent again.
UPDATE "NotificationLog" SET
  "status" = CASE WHEN "success" THEN 'SENT' ELSE 'FAILED' END::"NotificationStatus",
  "sentAt" = CASE WHEN "success" THEN "createdAt" END,
  "detail" = CASE "detail" WHEN 'bot_status_422' THEN 'dms_closed' WHEN 'TimeoutError' THEN 'bot_timeout' ELSE "detail" END,
  "attempts" = 1;

ALTER TABLE "NotificationLog" DROP COLUMN "success";

CREATE INDEX "NotificationLog_status_nextAttemptAt_idx" ON "NotificationLog"("status", "nextAttemptAt");
CREATE INDEX "NotificationLog_discordId_idx" ON "NotificationLog"("discordId");
