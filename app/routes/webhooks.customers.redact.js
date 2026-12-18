import { authenticate } from "../shopify.server";

export async function action({ request }) {
  const { shop, topic, payload } =
    await authenticate.webhook(request);

  console.log("Customer data deletion request received", {
    shop,
    topic,
    customerId: payload.customer?.id,
  });

  return new Response("OK", { status: 200 });
}