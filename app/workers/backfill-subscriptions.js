import db from "../db.server";
import { unauthenticated } from "../shopify.server";
import { withSubscriptionLock } from "../services/subscription.server";

async function backfillSubscriptions() {
  const sessions = await db.session.findMany({
    where: {
      isOnline: false,
    },
    distinct: ["shop"],
    select: {
      shop: true,
    },
  });

  let created = 0;
  let skipped = 0;
  let failed = 0;

  for (const { shop } of sessions) {
    try {
      const state = await withSubscriptionLock(
        shop,
        async (tx) => {
          const session = await tx.session.findFirst({
            where: {
              shop,
              isOnline: false,
            },
            select: {
              id: true,
            },
          });

          if (!session) {
            return null;
          }

          const existing =
            await tx.shopSubscription.findUnique({
              where: { shop },
            });

          if (existing) {
            return null;
          }

          const { admin } =
            await unauthenticated.admin(shop);

          const response = await admin.graphql(`
            #graphql
            query ActiveAppSubscriptions {
              currentAppInstallation {
                activeSubscriptions {
                  id
                  name
                  status
                  test
                }
              }
            }
          `);

          if (!response.ok) {
            throw new Error("Subscription request failed");
          }

          const result = await response.json();

          if (
            result.errors?.length ||
            !result.data?.currentAppInstallation
          ) {
            throw new Error("Subscription query failed");
          }

          const subscriptions =
            result.data.currentAppInstallation.activeSubscriptions;

          const subscription = subscriptions.find(
            (item) =>
              item.name === "CatalogFlow Pro" &&
              item.status === "ACTIVE" &&
              item.test === true
          );

          const saved =
            await tx.shopSubscription.createMany({
              data: [
                {
                  shop,
                  isPro: Boolean(subscription),
                  subscriptionId: subscription?.id ?? null,
                  status: subscription
                    ? "ACTIVE"
                    : "INACTIVE",
                  isTest: subscription?.test === true,
                },
              ],
              skipDuplicates: true,
            });

          if (saved.count === 0) {
            return null;
          }

          return {
            isPro: Boolean(subscription),
          };
        }
      );

      if (!state) {
        skipped++;
        continue;
      }

      created++;

      console.log("Subscription imported:", {
        shop,
        isPro: state.isPro,
      });
    } catch (error) {
      failed++;

      console.error("Subscription import failed:", {
        shop,
        error: error.message,
      });
    }
  }

  console.log("Subscription backfill completed:", {
    total: sessions.length,
    created,
    skipped,
    failed,
  });

  if (failed > 0) {
    process.exitCode = 1;
  }
}

backfillSubscriptions()
  .catch((error) => {
    console.error("Subscription backfill failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });