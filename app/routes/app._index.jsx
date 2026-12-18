import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { getProductStats } from "../services/shopify-products.server";
import db from "../db.server";

export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);

  const stats = await getProductStats(admin);

  const feeds = await db.productFeed.findMany({
    where: {
      shop: session.shop,
    },
    select: {
      status: true,
      productCount: true,
      lastSyncAt: true,
    },
  });

  const activeFeeds = feeds.filter(
    (feed) => feed.status === "ACTIVE"
  ).length;

  const syncedProducts = feeds
    .filter((feed) => feed.lastSyncAt !== null)
    .reduce((total, feed) => total + feed.productCount, 0);

  return {
    stats,
    syncedProducts,
    activeFeeds,
    metaFeed: feeds.length > 0 ? feeds[0] : null,
  };
}

function StatCard({ title, value }) {
  return (
    <s-box
      padding="base"
      border="base"
      borderRadius="base"
    >
      <s-stack direction="block" gap="base">
        <s-text color="subdued">{title}</s-text>
        <s-heading>{value.toLocaleString("en-US")}</s-heading>
      </s-stack>
    </s-box>
  );
}

export default function Dashboard() {
  const { stats, syncedProducts, activeFeeds, metaFeed } = useLoaderData();

  return (
    <s-page heading="Overview">
      <s-section>
        <s-stack direction="block" gap="base">
          <s-heading>Welcome to CatalogFlow</s-heading>
          <s-paragraph>
            Manage your Shopify product catalog
            and prepare your products for Meta.
          </s-paragraph>
        </s-stack>
      </s-section>

      <s-section heading="Store overview">
        <s-grid gridTemplateColumns="repeat(2, 1fr)" gap="base">
          <StatCard
            title="Total products"
            value={stats.totalProducts}
          />
          <StatCard
            title="Active products"
            value={stats.activeProducts}
          />
          <StatCard
            title="Synced products"
            value={syncedProducts}
          />
          <StatCard
            title="Active feeds"
            value={activeFeeds}
          />
        </s-grid>
      </s-section>

      <s-section heading="Meta product feed">
        <s-box
          border="base"
          borderRadius="base"
          padding="base"
        >
          <s-stack direction="block" gap="base">
            {metaFeed ? (
              <>
                <s-badge
                  tone={
                    metaFeed.status === "ACTIVE"
                      ? "success"
                      : "caution"
                  }
                >
                  {metaFeed.status}
                </s-badge>

                <s-paragraph>
                  Synced products: {metaFeed.productCount}
                </s-paragraph>

                <s-paragraph>
                  Last synced:{" "}
                  {metaFeed.lastSyncAt
                    ? new Date(metaFeed.lastSyncAt).toLocaleString()
                    : "Never"}
                </s-paragraph>

                <s-button href="/app/feeds">
                  Manage Feed
                </s-button>
              </>
            ) : (
              <>
                <s-badge tone="caution">
                  Not configured
                </s-badge>

                <s-paragraph>
                  No Meta product feed has been configured
                  for this store.
                </s-paragraph>

                <s-button href="/app/feeds">
                  Create Meta Feed
                </s-button>
              </>
            )}
          </s-stack>
        </s-box>
      </s-section>
    </s-page>
  );
}
