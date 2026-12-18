import db from "../db.server";

const STALE_SYNC_MINUTES = 10;

export async function hasActiveProSubscription(shop) {
  const subscription = await db.shopSubscription.findUnique({
    where: { shop },
    select: {
      isPro: true,
    },
  });

  return subscription?.isPro === true;
}

export async function recoverStaleFeeds() {
  const cutoff = new Date(
    Date.now() - STALE_SYNC_MINUTES * 60 * 1000
  );

  const staleFeeds = await db.productFeed.findMany({
    where: {
      syncStatus: "RUNNING",
      syncStartedAt: {
        lt: cutoff,
      },
    },
    select: {
      id: true,
    },
  });

  for (const feed of staleFeeds) {
    const recovered = await db.productFeed.updateMany({
      where: {
        id: feed.id,
        syncStatus: "RUNNING",
        syncStartedAt: {
          lt: cutoff,
        },
      },
      data: {
        syncStatus: "FAILED",
        syncError: "Previous sync timed out",
        needsSync: true,
      },
    });

    if (recovered.count > 0) {
      await db.feedSyncLog.updateMany({
        where: {
          feedId: feed.id,
          status: "RUNNING",
        },
        data: {
          status: "FAILED",
          errorMessage: "Previous sync timed out",
          completedAt: new Date(),
        },
      });
    }
  }

  return staleFeeds.length;
}
