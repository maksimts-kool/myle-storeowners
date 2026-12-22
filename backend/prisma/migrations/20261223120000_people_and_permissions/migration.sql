-- Game owners added in the portal, next to the fixed ones in ADMIN_DISCORD_IDS.
CREATE TABLE "GameOwner" (
    "discordId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "addedByDiscordId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameOwner_pkey" PRIMARY KEY ("discordId")
);

-- One row (id 1), written the first time a game owner changes a permission.
-- The defaults are what everyone could do before permissions existed.
CREATE TABLE "RolePermissions" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "ownerUpload" BOOLEAN NOT NULL DEFAULT true,
    "ownerDownload" BOOLEAN NOT NULL DEFAULT true,
    "ownerHistory" BOOLEAN NOT NULL DEFAULT true,
    "ownerSuggestName" BOOLEAN NOT NULL DEFAULT true,
    "ownerTemplates" BOOLEAN NOT NULL DEFAULT true,
    "memberOwners" BOOLEAN NOT NULL DEFAULT true,
    "memberFileDetails" BOOLEAN NOT NULL DEFAULT true,
    "memberRooms" BOOLEAN NOT NULL DEFAULT true,
    "memberDownload" BOOLEAN NOT NULL DEFAULT false,
    "memberTemplates" BOOLEAN NOT NULL DEFAULT false,
    "updatedByDiscordId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RolePermissions_pkey" PRIMARY KEY ("id")
);
