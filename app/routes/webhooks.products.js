import { getBoss } from "../services/pg-boss.server";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export async function action({ request }) {
  const { topic, shop, webhookId } =
    await authenticate.webhook(request);

  const supportedTopics = [
    "PRODUCTS_CREATE",
    "PRODUCTS_UPDATE",
    "PRODUCTS_DELETE",
  ];

  if (!supportedTopics.includes(topic)) {
    return new Response("Unsupported topic", {
      status: 200,
    });
  }

  await db.productFeed.updateMany({
    where: {
      shop,
      status: "ACTIVE",
    },
    data: {
      needsSync: true,
      changeVersion: {
        increment: 1,
      },
    },
  });

  const feeds = await db.productFeed.findMany({
    where: {
      shop,
      status: "ACTIVE",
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
          automatic: true,
        },
        {
          startAfter: 60,
          singletonKey: `auto-${feed.id}`,
          singletonSeconds: 60,
        }
      );
    }
  }

  console.log("Product webhook received", {
    topic,
    shop,
    webhookId,
  });

  return new Response("OK", {
    status: 200,
  });
}