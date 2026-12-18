-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "scope" TEXT,
    "expires" TIMESTAMP(3),
    "accessToken" TEXT NOT NULL,
    "userId" BIGINT,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "accountOwner" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT,
    "collaborator" BOOLEAN DEFAULT false,
    "emailVerified" BOOLEAN DEFAULT false,
    "refreshToken" TEXT,
    "refreshTokenExpires" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductFeed" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Meta Product Feed',
    "token" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "csvContent" TEXT,
    "syncStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "needsSync" BOOLEAN NOT NULL DEFAULT false,
    "syncError" TEXT,
    "syncStartedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "productCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "changeVersion" INTEGER NOT NULL DEFAULT 0,
    "includeOutOfStock" BOOLEAN NOT NULL DEFAULT true,
    "collectionFilterMode" TEXT NOT NULL DEFAULT 'ALL',
    "selectedCollectionIds" TEXT NOT NULL DEFAULT '[]',
    "warningCount" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "validationIssues" TEXT NOT NULL DEFAULT '[]',

    CONSTRAINT "ProductFeed_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedSyncLog" (
    "id" TEXT NOT NULL,
    "feedId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "productCount" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "FeedSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductFeed_token_key" ON "ProductFeed"("token");

-- CreateIndex
CREATE INDEX "ProductFeed_shop_idx" ON "ProductFeed"("shop");

-- CreateIndex
CREATE INDEX "FeedSyncLog_feedId_startedAt_idx" ON "FeedSyncLog"("feedId", "startedAt");

-- AddForeignKey
ALTER TABLE "FeedSyncLog" ADD CONSTRAINT "FeedSyncLog_feedId_fkey" FOREIGN KEY ("feedId") REFERENCES "ProductFeed"("id") ON DELETE CASCADE ON UPDATE CASCADE;

