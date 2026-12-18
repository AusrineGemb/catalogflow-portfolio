import { Form, useLoaderData, redirect } from "react-router";
import { authenticate } from "../shopify.server";
import { withSubscriptionLock } from "../services/subscription.server";

export const loader = async ({ request }) => {
  const { billing, session } = await authenticate.admin(request);

  const hasActivePayment = await withSubscriptionLock(
    session.shop,
    async (tx) => {
      const offlineSession = await tx.session.findFirst({
        where: {
          shop: session.shop,
          isOnline: false,
        },
        select: {
          id: true,
        },
      });

      if (!offlineSession) {
        throw new Response("Shop session not found", {
          status: 401,
        });
      }

      const { hasActivePayment, appSubscriptions } =
        await billing.check({
          plans: ["CatalogFlow Pro"],
          isTest: true,
        });

      const subscription = appSubscriptions?.find(
        (item) =>
          item.name === "CatalogFlow Pro" &&
          item.status === "ACTIVE" &&
          item.test === true
      );

      await tx.shopSubscription.upsert({
        where: {
          shop: session.shop,
        },
        create: {
          shop: session.shop,
          isPro: hasActivePayment,
          subscriptionId: subscription?.id ?? null,
          status: hasActivePayment ? "ACTIVE" : "INACTIVE",
          isTest: subscription?.test === true,
        },
        update: {},
      });

      return hasActivePayment;
    }
  );

  return { hasActivePayment };
};

export const action = async ({ request }) => {
  const { billing } = await authenticate.admin(request);

  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "downgrade") {
    const { appSubscriptions } = await billing.check({
      plans: ["CatalogFlow Pro"],
      isTest: true,
    });

    for (const subscription of appSubscriptions) {
      await billing.cancel({
        subscriptionId: subscription.id,
        isTest: true,
        prorate: false,
      });
    }

    return redirect("/app/billing");
  }

  if (intent === "upgrade") {
    return await billing.request({
      plan: "CatalogFlow Pro",
      isTest: true,
      returnUrl: new URL(
        "/app/billing",
        request.url
      ).toString(),
    });
  }

  return new Response("Invalid action", {
    status: 400,
  });
};

export default function BillingPage() {
  const { hasActivePayment } = useLoaderData();

  return (
    <s-page heading="CatalogFlow Plans">
      <s-section heading="Choose your plan">
        <s-paragraph>
          Current plan: {hasActivePayment ? "Pro" : "Free"}
        </s-paragraph>

        <s-paragraph>
          {hasActivePayment
            ? "Your Pro plan includes unlimited products and automatic feed synchronization."
            : "Your Free plan includes up to 100 products per feed and manual synchronization."}
        </s-paragraph>

        <s-paragraph>
          Free plan: Up to 100 products per feed and manual
          synchronization.
        </s-paragraph>

        <s-paragraph>
          Pro plan: Unlimited products per feed, manual and
          automatic synchronization for $9.99 every 30 days.
        </s-paragraph>

        <Form method="post" reloadDocument>
          <input
            type="hidden"
            name="intent"
            value={hasActivePayment ? "downgrade" : "upgrade"}
          />

          <button
            type="submit"
            style={{
              marginTop: "16px",
              padding: "10px 20px",
              backgroundColor: hasActivePayment
                ? "#ffffff"
                : "#008060",
              color: hasActivePayment
                ? "#303030"
                : "white",
              border: hasActivePayment
                ? "1px solid #8c9196"
                : "none",
              borderRadius: "6px",
              cursor: "pointer",
            }}
          >
            {hasActivePayment
              ? "Downgrade to Free"
              : "Upgrade to Pro"}
          </button>
        </Form>
      </s-section>
    </s-page>
  );
}