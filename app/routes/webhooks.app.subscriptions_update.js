import { authenticate, unauthenticated } from "../shopify.server";
import db from "../db.server";
import { getBoss } from "../services/pg-boss.server";
import { withSubscriptionLock } from "../services/subscription.server";

export async function action({ request }) {
  const { shop, topic, payload } =
    await authenticate.webhook(request);

  const subscription = payload.app_subscription;

  if (!subscription) {
    return new Response("Invalid subscription payload", {
      status: 400,
    });
  }

  if (subscription.name !== "CatalogFlow Pro") {
    return new Response("OK", { status: 200 });
  }

  const state = await withSubscriptionLock(shop, async (tx) => {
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

    const { admin } = await unauthenticated.admin(shop);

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

    const activeSubscription = subscriptions.find(
      (item) =>
        item.name === "CatalogFlow Pro" &&
        item.status === "ACTIVE" &&
        item.test === true
    );

    const isPro = Boolean(activeSubscription);

    const data = {
      subscriptionId: activeSubscription?.id ?? null,
      status: isPro ? "ACTIVE" : "INACTIVE",
      isPro,
      isTest: activeSubscription?.test === true,
      shopifyUpdatedAt: new Date(subscription.updated_at),
    };

    await tx.shopSubscription.upsert({
      where: { shop },
      create: {
        shop,
        ...data,
      },
      update: data,
    });

    return { isPro };
  });

  if (!state) {
    return new Response("OK", { status: 200 });
  }

  const { isPro } = state;

  const feeds = await db.productFeed.findMany({
    where: {
      shop,
      status: "ACTIVE",
      ...(isPro ? {} : { productCount: { gt: 100 } }),
    },
    select: {
      id: true,
    },
  });

  if (feeds.length > 0) {
    const boss = await getBoss();

    for (const feed of feeds) {
      await boss.send(
        "sync-feed",
        {
          feedId: feed.id,
          automatic: false,
        },
        {
          singletonKey: `plan-change-${feed.id}`,
          singletonSeconds: 60,
        }
      );
    }
  }

  console.log("Subscription updated:", {
    shop,
    topic,
    isPro,
    queuedFeeds: feeds.length,
  });

  return new Response("OK", { status: 200 });
}