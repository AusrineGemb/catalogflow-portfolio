import db from "../db.server";
import { unauthenticated } from "../shopify.server";
import { getFeedProducts } from "./feed-products.server";
import { generateMetaCsv } from "./meta-feed.server";
import { validateFeedProducts } from "./feed-validation.server";
import { hasActiveProSubscription } from "./feed-worker.server";

export async function syncFeed(feedId) {
  const claimed = await db.productFeed.updateMany({
    where: {
      id: feedId,
      status: "ACTIVE",
      syncStatus: {
        not: "RUNNING",
      },
    },
    data: {
      syncStatus: "RUNNING",
      syncError: null,
      syncStartedAt: new Date(),
    },
  });

  if (claimed.count !== 1) {
    throw new Error(
      "Feed is inactive or synchronization is already running"
    );
  }

  let logId = null;

  try {
    const feed = await db.productFeed.findUniqueOrThrow({
      where: { id: feedId },
    });

    const startedVersion = feed.changeVersion;

    const log = await db.feedSyncLog.create({
      data: {
        feedId,
        status: "RUNNING",
        startedAt: new Date(),
      },
    });

    logId = log.id;

    const { admin } = await unauthenticated.admin(
      feed.shop
    );

    const hasPro = await hasActiveProSubscription(feed.shop);

    const selectedCollectionIds = JSON.parse(
      feed.selectedCollectionIds
    );

    const data = await getFeedProducts(admin, {
      productLimit: hasPro ? Infinity : 100,
      collectionFilterMode: feed.collectionFilterMode,
      selectedCollectionIds,
      includeOutOfStock: feed.includeOutOfStock,
    });

    const productsToExport = data.products;

    const productsForValidation = productsToExport.map((product) => ({
      ...product,
      variants: {
        ...product.variants,
        nodes: product.variants.nodes.filter(
          (variant) =>
            feed.includeOutOfStock || variant.availableForSale
        ),
      },
    }));

    const validation = validateFeedProducts(productsForValidation);

    console.log("Feed validation:", {
      feedId,
      products: productsToExport.length,
      warnings: validation.warningCount,
      errors: validation.errorCount,
    });

   const csv = generateMetaCsv(productsToExport, {
      shopDomain: data.shopDomain,
      currencyCode: data.currencyCode,
      includeOutOfStock: feed.includeOutOfStock,
    });

    const exportedProductCount = productsToExport.filter(
      (product) =>
        product.status === "ACTIVE" &&
        product.variants.nodes.some(
          (variant) =>
            feed.includeOutOfStock || variant.availableForSale
        )
    ).length;

    const completedAt = new Date();

    await db.$transaction(async (tx) => {
      await tx.productFeed.update({
        where: { id: feedId },
        data: {
          csvContent: csv,
          productCount: exportedProductCount,

          warningCount: validation.warningCount,
          errorCount: validation.errorCount,
          validationIssues: JSON.stringify(validation.issues),

          syncStatus: "SUCCESS",
          syncError: null,
          lastSyncAt: completedAt,
        },
      });
      await tx.productFeed.updateMany({
        where: {
          id: feedId,
          changeVersion: startedVersion,
        },
        data: {
          needsSync: false,
        },
      });

      await tx.feedSyncLog.update({
        where: { id: logId },
        data: {
          status: "SUCCESS",
          productCount: exportedProductCount,
          completedAt,
        },
      });
    });

    return {
      productCount: exportedProductCount,
    };
  } catch (error) {
    console.error("Feed synchronization failed:", {
      feedId,
      message: error instanceof Error
        ? error.message
        : String(error),
    });
    const message =
      error instanceof Error
        ? error.message
        : "Unknown synchronization error";

    await db.$transaction(async (tx) => {
      await tx.productFeed.update({
        where: { id: feedId },
        data: {
          syncStatus: "FAILED",
          syncError: message.slice(0, 500),
          needsSync: true,
        },
      });

      if (logId) {
        await tx.feedSyncLog.update({
          where: { id: logId },
          data: {
            status: "FAILED",
            errorMessage: message.slice(0, 500),
            completedAt: new Date(),
          },
        });
      }
    });

    throw error;
  }
}
