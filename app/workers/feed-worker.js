import db from "../db.server";
import { getBoss } from "../services/pg-boss.server";
import { syncFeed } from "../services/feed-sync.server";
import {
  hasActiveProSubscription,
  recoverStaleFeeds,
} from "../services/feed-worker.server";

async function hasOfflineSession(shop) {
  const session = await db.session.findFirst({
    where: {
      shop,
      isOnline: false,
    },
    select: {
      id: true,
    },
  });

  return Boolean(session);
}

async function runWorker() {
  console.log("CatalogFlow background worker started");

  const boss = await getBoss();

  await boss.createQueue("feed-maintenance");

  await boss.work("sync-feed", async (jobs) => {
    for (const job of jobs) {
      const { feedId, automatic } = job.data;

      const feed = await db.productFeed.findUnique({
        where: { id: feedId },
        select: {
          shop: true,
          status: true,
          needsSync: true,
          syncStatus: true,
          lastSyncAt: true,
        },
      });

      if (!feed || feed.status !== "ACTIVE") {
        continue;
      }

      if (!(await hasOfflineSession(feed.shop))) {
        console.log("Feed sync skipped: missing offline session", {
          feedId,
          shop: feed.shop,
        });

        continue;
      }

      if (automatic) {
        const hasPro = await hasActiveProSubscription(feed.shop);

        if (!hasPro) {
          console.log("Automatic sync skipped: Free plan", {
            feedId,
          });
          continue;
        }

        const isDue =
          !feed.lastSyncAt ||
          Date.now() - feed.lastSyncAt.getTime() >= 60 * 60 * 1000;

        if (!feed.needsSync && !isDue) {
          continue;
        }
      }

      if (feed.syncStatus === "RUNNING") {
        throw new Error("Feed synchronization is already running");
      }

      console.log("Processing queued feed:", feedId);

      await syncFeed(feedId);
      const updatedFeed = await db.productFeed.findUnique({
        where: { id: feedId },
        select: {
          needsSync: true,
          status: true,
        },
      });

      if (
        updatedFeed?.needsSync &&
        updatedFeed.status === "ACTIVE"
      ) {
        await boss.send(
          "sync-feed",
          {
            feedId,
            automatic: true,
          },
          {
            startAfter: 60,
            singletonKey: `auto-${feedId}`,
            singletonSeconds: 60,
          }
        );
      }
    }
  });

  await boss.work("feed-maintenance", async () => {
    await recoverStaleFeeds();

    const feeds = await db.productFeed.findMany({
      where: {
        status: "ACTIVE",
        syncStatus: {
          not: "RUNNING",
        },
        OR: [
          { needsSync: true },
          { lastSyncAt: null },
          {
            lastSyncAt: {
              lt: new Date(Date.now() - 60 * 60 * 1000),
            },
          },
        ],
      },
      select: {
        id: true,
        shop: true,
      },
    });

    for (const feed of feeds) {
      try {
        if (!(await hasOfflineSession(feed.shop))) {
          console.log("Maintenance skipped: missing offline session", {
            feedId: feed.id,
            shop: feed.shop,
          });

          continue;
        }

        const hasPro = await hasActiveProSubscription(feed.shop);

        if (!hasPro) {
          continue;
        }

        await boss.send(
          "sync-feed",
          {
            feedId: feed.id,
            automatic: true,
          },
          {
            startAfter: 60,
            singletonKey: `auto-${feed.id}`,
            singletonSeconds: 60,
          }
        );
      } catch (error) {
        console.error("Feed maintenance failed:", {
          feedId: feed.id,
          shop: feed.shop,
          error: error.message,
        });
      }
    }
    
  });

  await boss.schedule(
    "feed-maintenance",
    "* * * * *"
  );

  console.log("pg-boss sync-feed worker registered");
  console.log("pg-boss feed-maintenance worker registered");
}

runWorker().catch((error) => {
  console.error("Worker failed:", error);
  process.exit(1);
});