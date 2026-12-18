import { authenticate } from "../shopify.server";
import { withSubscriptionLock } from "../services/subscription.server";

export async function action({ request }) {
  const { shop, topic } = await authenticate.webhook(request);

  await withSubscriptionLock(shop, async (tx) => {
    await tx.shopSubscription.deleteMany({
      where: { shop },
    });

    await tx.productFeed.deleteMany({
      where: { shop },
    });

    await tx.session.deleteMany({
      where: { shop },
    });
  });

  console.log("Shop data deleted", {
    shop,
    topic,
  });

  return new Response("OK", { status: 200 });
}