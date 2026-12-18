import { authenticate } from "../shopify.server";

export async function action({ request }) {
  const { shop, topic } = await authenticate.webhook(request);

  console.log("Customer data request received", {
    shop,
    topic,
  });

  return new Response("OK", { status: 200 });
}