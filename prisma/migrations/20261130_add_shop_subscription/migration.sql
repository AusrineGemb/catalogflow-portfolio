CREATE TABLE "ShopSubscription" (
    "shop" TEXT NOT NULL,
    "isPro" BOOLEAN NOT NULL DEFAULT false,
    "subscriptionId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'INACTIVE',
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "shopifyUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopSubscription_pkey" PRIMARY KEY ("shop")
);