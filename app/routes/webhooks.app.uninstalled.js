import { authenticate } from "../shopify.server";
import { withSubscriptionLock } from "../services/subscription.server";

export const action = async ({ request }) => {
  const { shop, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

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

  console.log("Uninstalled shop data removed:", { shop });

  return new Response("OK", { status: 200 });
};