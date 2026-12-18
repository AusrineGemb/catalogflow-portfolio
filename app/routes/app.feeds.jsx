import { useEffect, useState } from "react";
import { useLoaderData, useFetcher } from "react-router";
import { authenticate } from "../shopify.server";
import { getOrCreateMetaFeed } from "../services/feeds.server";
import db from "../db.server";
import { getShopifyCollections } from "../services/feed-collections.server";
import { parseFeedPreview } from "../services/feed-preview.server";
import { getBoss } from "../services/pg-boss.server";

export async function loader({ request }) {
  const { admin, session } = await authenticate.admin(request);
  const { billing } = await authenticate.admin(request);

    const { hasActivePayment } = await billing.check({
      plans: ["CatalogFlow Pro"],
      isTest: true,
    });

  const collections = await getShopifyCollections(admin);

  const feed = await db.productFeed.findFirst({
    where: {
      shop: session.shop,
      name: "Meta Product Feed",
    },
    include: {
      syncLogs: {
        orderBy: {
          startedAt: "desc",
        },
        take: 10,
      },
    },
  });

  const origin = process.env.SHOPIFY_APP_URL || new URL(request.url).origin;

  return {
  collections,
  hasActivePayment,
  feed: feed ? {
              id: feed.id,
              preview: parseFeedPreview(feed.csvContent, 100),
              status: feed.status,
              syncStatus: feed.syncStatus,
              productCount: feed.productCount,
              warningCount: feed.warningCount,
              errorCount: feed.errorCount,
              validationIssues: JSON.parse(feed.validationIssues),
              lastSyncAt: feed.lastSyncAt?.toISOString() ?? null,
              includeOutOfStock: feed.includeOutOfStock,
              collectionFilterMode: feed.collectionFilterMode,
              selectedCollectionIds: JSON.parse(
                feed.selectedCollectionIds
              ),
              url: `${origin}/feeds/${feed.token}`,
              syncLogs: feed.syncLogs.map((log) => ({
                id: log.id,
                status: log.status,
                productCount: log.productCount,
                startedAt: log.startedAt.toISOString(),
                completedAt:
                  log.completedAt?.toISOString() ?? null,
                errorMessage: log.errorMessage,
              })),
            }
          : null,
  };
}

export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "create") {
    const feed = await getOrCreateMetaFeed(session.shop);

    return {
      success: true,
      feedId: feed.id,
    };
  }

  if (intent === "sync") {
    const feed = await db.productFeed.findFirst({
      where: {
        shop: session.shop,
        name: "Meta Product Feed",
      },
    });

    if (!feed) {
      return new Response("Feed not found", {
        status: 404,
      });
    }

    try {
      const boss = await getBoss();
      const jobId = await boss.send("sync-feed", {
        feedId: feed.id,
      });

      if (!jobId) {
        throw new Error("Failed to queue feed synchronization");
      }

      return {
        success: true,
        intent: "sync",
        queued: true,
      };
    } catch (error) {
      return {
        success: false,
        intent: "sync",
        error: error.message,
      };
    }
  }

  if (intent === "toggle-status") {
    const feed = await db.productFeed.findFirst({
      where: {
        shop: session.shop,
        name: "Meta Product Feed",
      },
    });

    if (!feed) {
      return new Response("Feed not found", {
        status: 404,
      });
    }

    const nextStatus =
      feed.status === "ACTIVE" ? "PAUSED" : "ACTIVE";

    await db.productFeed.update({
      where: { id: feed.id },
      data: {
        status: nextStatus,
        needsSync: nextStatus === "ACTIVE",
      },
    });

    return {
      success: true,
      intent: "toggle-status",
      status: nextStatus,
    };
  }

  if (intent === "save-settings") {
    const feed = await db.productFeed.findFirst({
      where: {
        shop: session.shop,
        name: "Meta Product Feed",
      },
    });

    if (!feed) {
      return new Response("Feed not found", {
        status: 404,
      });
    }

    const value = formData.get("includeOutOfStock");

    if (value !== "true" && value !== "false") {
      return new Response("Invalid setting", {
        status: 400,
      });
    }

    const includeOutOfStock = value === "true";

    await db.productFeed.update({
      where: { id: feed.id },
      data: {
        includeOutOfStock,
        needsSync: true,
        changeVersion: {
          increment: 1,
        },
      },
    });

    return {
      success: true,
      intent: "save-settings",
      message: "Feed settings saved successfully.",
    };
  }


if (intent === "save-collection-filters") {
  const feed = await db.productFeed.findFirst({
    where: {
      shop: session.shop,
      name: "Meta Product Feed",
    },
  });

  if (!feed) {
    return new Response("Feed not found", {
      status: 404,
    });
  }

  const mode = formData.get("collectionFilterMode");

  console.log("Collection filter submitted:", mode);

  if (mode !== "ALL" && mode !== "SELECTED") {
    return new Response("Invalid collection filter mode", {
      status: 400,
    });
  }

  const selectedIds = [
    ...new Set(
      formData
        .getAll("selectedCollectionIds")
        .filter(
          (id) =>
            typeof id === "string" &&
            /^gid:\/\/shopify\/Collection\/\d+$/.test(id)
        )
    ),
  ];

  if (mode === "SELECTED" && selectedIds.length === 0) {
    return {
      success: false,
      intent: "save-collection-filters",
      error: "Select at least one collection.",
    };
  }

 
  const updatedFeed = await db.productFeed.update({
    where: { id: feed.id },
    data: {
      collectionFilterMode: mode,
      selectedCollectionIds: JSON.stringify(selectedIds),
      needsSync: true,
      changeVersion: {
        increment: 1,
      },
    },
  });

console.log("Collection filter saved:", {
  id: updatedFeed.id,
  mode: updatedFeed.collectionFilterMode,
  selectedIds: updatedFeed.selectedCollectionIds,
});


  return {
    success: true,
    intent: "save-collection-filters",
  };
}


  return new Response("Invalid action", {
    status: 400,
  });
}

export default function FeedsPage() {
  const { feed, collections, hasActivePayment } = useLoaderData();
  const fetcher = useFetcher();

  const [includeOutOfStock, setIncludeOutOfStock] = useState(
    String(feed?.includeOutOfStock ?? true)
  );

  const [collectionMode, setCollectionMode] = useState(
    feed?.collectionFilterMode ?? "ALL"
  );

  const [previewSearch, setPreviewSearch] = useState("");
  const [feedUrlCopied, setFeedUrlCopied] = useState(false);
  const [previewDownloadStarted, setPreviewDownloadStarted] = useState(false);
  const [previewCsvColumns, setPreviewCsvColumns] = useState([
    "id",
    "title",
    "price",
    "availability",
    "link",
    "image_link",
  ]);
  useEffect(() => {
    if (!previewDownloadStarted) return;

    const timeoutId = setTimeout(() => {
      setPreviewDownloadStarted(false);
    }, 3000);

    return () => clearTimeout(timeoutId);
  }, [previewDownloadStarted]);
  useEffect(() => {
    if (!feedUrlCopied) return;

    const timeoutId = setTimeout(() => {
      setFeedUrlCopied(false);
    }, 3000);

    return () => clearTimeout(timeoutId);
  }, [feedUrlCopied]);

  const [previewSort, setPreviewSort] = useState("default");
  const [previewAvailability, setPreviewAvailability] = useState("all");
  const [previewLimit, setPreviewLimit] = useState(10);
  const [previewPage, setPreviewPage] = useState(1);

  useEffect(() => {
    setPreviewPage(1);
  }, [previewSearch, previewSort, previewAvailability, previewLimit]);

  const filteredPreview = (feed?.preview ?? []).filter((item) => {
    const matchesSearch = item.title
      .toLowerCase()
      .includes(previewSearch.toLowerCase().trim());

    const matchesAvailability =
      previewAvailability === "all" ||
      item.availability?.toLowerCase().trim() === previewAvailability;

    return matchesSearch && matchesAvailability;
  });

  const sortedPreview = [...filteredPreview].sort((a, b) => {
    if (previewSort === "default") return 0;

    const getPrice = (item) => {
      const price = Number.parseFloat(
        String(item.price).replace(/[^0-9.,]/g, "").replace(",", ".")
      );

      return Number.isFinite(price) ? price : 0;
    };

    const priceA = getPrice(a);
    const priceB = getPrice(b);

    return previewSort === "price-asc"
      ? priceA - priceB
      : priceB - priceA;
  });

  const totalPreviewPages = Math.max(
    1,
    Math.ceil(sortedPreview.length / previewLimit)
  );

  const currentPreviewPage = Math.min(previewPage, totalPreviewPages);

  const previewStartIndex = (currentPreviewPage - 1) * previewLimit;

  const paginatedPreview = sortedPreview.slice(
    previewStartIndex,
    previewStartIndex + previewLimit
  );

  const previewEndIndex = Math.min(
    previewStartIndex + previewLimit,
    sortedPreview.length
  );

  const [selectedCollectionIds, setSelectedCollectionIds] =
    useState(feed?.selectedCollectionIds ?? []);

  useEffect(() => {
    setCollectionMode(
      feed?.collectionFilterMode ?? "ALL"
    );

    setSelectedCollectionIds(
      feed?.selectedCollectionIds ?? []
    );
  }, [
    feed?.collectionFilterMode,
    JSON.stringify(feed?.selectedCollectionIds),
  ]);

  function toggleCollection(id, checked) {
    setSelectedCollectionIds((current) =>
      checked
        ? [...new Set([...current, id])]
        : current.filter((item) => item !== id)
    );
  }


  useEffect(() => {
    setIncludeOutOfStock(
      String(feed?.includeOutOfStock ?? true)
    );
  }, [feed?.includeOutOfStock]);

  const isPreviewModified =
    previewSearch.trim() !== "" ||
    previewSort !== "default" ||
    previewAvailability !== "all" ||
    previewLimit !== 10 ||
    previewPage !== 1;

  const previewLastSynced = feed?.lastSyncAt
  ? new Date(feed.lastSyncAt).toISOString()
  : "Never";
  
  const previewExportInfo =
    `${sortedPreview.length} filtered variants ready to export (all pages)`;

  function resetPreviewCsvColumns() {
    setPreviewCsvColumns([
      "id",
      "title",
      "price",
      "availability",
      "link",
      "image_link",
    ]);
  }

  function downloadPreviewCsv() {
    const feedName = String(feed.name ?? "preview")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "preview";
      const headers = [
        "id",
        "title",
        "price",
        "availability",
        "link",
        "image_link",
      ].filter((column) => previewCsvColumns.includes(column));

      const escapeCsvValue = (value) => {
        const text = String(value ?? "");

        const safeText = /^[\s]*[=+\-@]/.test(text)
          ? `'${text}`
          : text;

    return `"${safeText.replace(/"/g, '""')}"`;
  };

  const rows = sortedPreview.map((item) =>
    headers.map((header) => escapeCsvValue(item[header])).join(","),
  );

  const csvContent = [
    headers.join(","),
    ...rows,
  ].join("\r\n");

  const blob = new Blob(["\uFEFF", csvContent], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  const now = new Date();
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  
  const time = [
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0"),
  ].join("-");

  link.download = `catalogflow-${feedName}-${date}-${time}.csv`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
  setPreviewDownloadStarted(true);
}

  function resetPreview() {
    setPreviewSearch("");
    setPreviewSort("default");
    setPreviewAvailability("all");
    setPreviewLimit(10);
    setPreviewPage(1);
  }
  const isSubmitting = fetcher.state !== "idle";

  async function copyFeedUrl() {
    if (!feed) return;

    try {
      await navigator.clipboard.writeText(feed.url);
      shopify.toast.show("Feed URL copied");
    } catch {
      shopify.toast.show("Could not copy URL", {
        isError: true,
      });
    }
  }

  return (
    <s-page heading="Product Feeds">
      <s-section heading="Your Plan">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            Current plan: {hasActivePayment ? "Pro" : "Free"}
          </s-paragraph>

          <s-paragraph>
            Automatic feed synchronization:{" "}
            {hasActivePayment ? "Enabled" : "Pro plan required"}
          </s-paragraph>

          {!hasActivePayment && (
            <s-button href="/app/billing">
              View Pro Plan
            </s-button>
          )}
        </s-stack>
      </s-section>
      <s-section heading="Facebook & Instagram">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            Create a product feed for Meta Commerce Manager.
          </s-paragraph>

          {!feed ? (
            
            <fetcher.Form method="post">
              <input
                type="hidden"
                name="intent"
                value="create"
              />

              <s-button
                type="submit"
                variant="primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Creating..." : "Create Meta Feed"}
              </s-button>
            </fetcher.Form>


          ) : (
            <s-box
              padding="base"
              border="base"
              borderRadius="base"
            >
              <s-stack direction="block" gap="base">
                <s-heading>Meta Product Feed</s-heading>

                <s-badge
                  tone={
                    feed.status === "ACTIVE"
                      ? "success"
                      : "warning"
                  }
                >
                  {feed.status}
                </s-badge>

                <fetcher.Form method="post">
                  <input
                    type="hidden"
                    name="intent"
                    value="toggle-status"
                  />

                  <s-button
                    type="submit"
                    disabled={isSubmitting}
                  >
                    {feed.status === "ACTIVE"
                      ? "Pause Feed"
                      : "Activate Feed"}
                  </s-button>
                </fetcher.Form>

                <s-paragraph>
                  Your product feed is ready.
                </s-paragraph>

                <s-text-field
                  label="Feed URL"
                  value={feed.url}
                  readOnly
                />

                <s-button onClick={copyFeedUrl}>
                  Copy Feed URL
                </s-button>

                <fetcher.Form method="post">
                  <input
                    type="hidden"
                    name="intent"
                    value="sync"
                  />

                  <s-button
                    type="submit"
                    variant="primary"
                    disabled={isSubmitting}
                  >
                    {isSubmitting
                      ? "Processing..."
                      : "Sync Now"}
                  </s-button>
                </fetcher.Form>

                {fetcher.data?.intent === "sync" &&
                  fetcher.data?.success === true && (
                    <s-banner tone="success">
                      {fetcher.data.queued
                        ? "Feed synchronization queued. It will run in the background."
                        : `Feed synchronized successfully. Products: ${fetcher.data.productCount}`}
                    </s-banner>
                  )}

                {fetcher.data?.intent === "sync" &&
                  fetcher.data?.success === false && (
                    <s-banner tone="critical">
                      {fetcher.data.error}
                    </s-banner>
                  )}
              </s-stack>
            </s-box>
          )}
        </s-stack>
      </s-section>

      {feed && (
        
        <s-section heading="Feed Settings">
          <s-paragraph>
            Collection save result: {JSON.stringify(fetcher.data ?? null)}
          </s-paragraph>
          <s-stack direction="block" gap="base">
            <s-paragraph>
              Choose which product variants to include
              in your Meta product feed.
            </s-paragraph>

            <fetcher.Form method="post">
              <input
                type="hidden"
                name="intent"
                value="save-settings"
              />

              <s-box padding="base" border="base" borderRadius="base">
                <s-stack direction="block" gap="base">
                  <s-heading>Available Shopify Collections</s-heading>

                  <s-paragraph>
                    Collections found: {collections.length}
                  </s-paragraph>

                  {collections.length === 0 ? (
                    <s-paragraph>
                      No collections found in this store.
                    </s-paragraph>
                  ) : (
                    collections.map((collection) => (
                      <s-paragraph key={collection.id}>
                        {collection.title}
                      </s-paragraph>
                    ))
                  )}
                </s-stack>
              </s-box>

              <s-stack direction="block" gap="base">
                
                <label htmlFor="includeOutOfStock">
                  Include out-of-stock products
                </label>

                <select
                  id="includeOutOfStock"
                  name="includeOutOfStock"
                  value={includeOutOfStock}
                  onChange={(event) =>
                    setIncludeOutOfStock(event.target.value)
                  }
                >
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>

                  <s-button
                    type="submit"
                    variant="primary"
                    disabled={isSubmitting}
                  >
                    Save Settings
                  </s-button>
              </s-stack>
              </fetcher.Form>
              
              <s-box padding="base" border="base" borderRadius="base">
                <s-stack direction="block" gap="base">
                  <s-heading>Collection Filters</s-heading>

                  <fetcher.Form method="post">
                    <input
                      type="hidden"
                      name="intent"
                      value="save-collection-filters"
                    />

                    <s-stack direction="block" gap="base">
                      <label htmlFor="collectionFilterMode">
                        Products to export
                      </label>

                      <select
                        id="collectionFilterMode"
                        name="collectionFilterMode"
                        value={collectionMode}
                        onChange={(event) =>
                          setCollectionMode(event.target.value)
                        }
                      >
                        <option value="ALL">All products</option>
                        <option value="SELECTED">
                          Only selected collections
                        </option>
                      </select>

                      {collectionMode === "SELECTED" && (
                        <s-stack direction="block" gap="base">
                          {collections.map((collection) => (
                            <label key={collection.id}>
                              <input
                                type="checkbox"
                                name="selectedCollectionIds"
                                value={collection.id}
                                checked={selectedCollectionIds.includes(
                                  collection.id
                                )}
                                onChange={(event) =>
                                  toggleCollection(
                                    collection.id,
                                    event.target.checked
                                  )
                                }
                              />
                              {" "}
                              {collection.title}
                            </label>
                          ))}
                        </s-stack>
                      )}

                      <s-button
                        type="submit"
                        variant="primary"
                        disabled={isSubmitting}
                      >
                        Save Collection Filters
                      </s-button>
                    </s-stack>
                  </fetcher.Form>

                  {fetcher.data?.intent ===
                    "save-collection-filters" &&
                    fetcher.data?.success === true && (
                      <s-banner tone="success">
                        Collection filters saved successfully.
                      </s-banner>
                    )}

                  {fetcher.data?.intent ===
                    "save-collection-filters" &&
                    fetcher.data?.success === false && (
                      <s-banner tone="critical">
                        {fetcher.data.error}
                      </s-banner>
                    )}
                </s-stack>
              </s-box>

            {fetcher.data?.intent === "save-settings" &&
              fetcher.data?.success === true && (
                <s-banner tone="success">
                  Feed settings saved successfully.
                  Synchronize the feed to apply changes.
                </s-banner>
              )}
          </s-stack>
        </s-section>
      )}

        {feed && (
          <s-section heading="Feed Quality">
            <s-stack direction="block" gap="base">
              <s-paragraph>
                Validation results from the latest successful synchronization.
              </s-paragraph>

              <s-paragraph>
                Last checked:{" "}
                {feed.lastSyncAt
                  ? new Date(feed.lastSyncAt).toISOString()
                  : "Never"}
              </s-paragraph>

              <s-banner tone="info">
                Feed quality results are updated after each successful
                synchronization. After fixing products in Shopify,
                run Sync Now to refresh the results.
              </s-banner>

              <s-paragraph>
                Exported products: {feed.productCount}
              </s-paragraph>

              <s-paragraph>
                Warnings: {feed.warningCount}
              </s-paragraph>

              <s-paragraph>
                Errors: {feed.errorCount}
              </s-paragraph>

              {feed.warningCount === 0 && feed.errorCount === 0 ? (
                <s-banner tone="success">
                  No validation issues found.
                </s-banner>
              ) : (
                <s-banner tone="warning">
                  Some products need attention.
                </s-banner>
              )}
              {feed.validationIssues.length > 0 && (
                <s-box padding="base" border="base" borderRadius="base">
                  <s-stack direction="block" gap="base">
                    <s-heading>Product Issues</s-heading>

                    {feed.validationIssues.map((issue, index) => (
                      <s-box
                        key={`${issue.productId}-${issue.code}-${issue.variantId ?? index}`}
                        padding="base"
                        border="base"
                        borderRadius="base"
                      >
                        <s-stack direction="block" gap="small">
                          <s-text>
                            <strong>{issue.productTitle}</strong>
                          </s-text>

                          <s-paragraph>
                            {issue.message}
                          </s-paragraph>

                          <s-badge
                            tone={issue.severity === "ERROR" ? "critical" : "warning"}
                          >
                            {issue.severity}
                          </s-badge>
                          <a
                            href={`shopify://admin/products/${issue.productId.split("/").pop()}`}
                            target="_top"
                            rel="noopener noreferrer"
                          >
                            Edit in Shopify
                          </a>
                        </s-stack>
                      </s-box>
                    ))}
                      </s-stack>
                    </s-box>
                  )}
            </s-stack>
          </s-section>
        )}

        {feed && (
          <s-section heading="Feed Preview">
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(feed.url);
                    setFeedUrlCopied(true);
                  } catch (error) {
                    console.error("Failed to copy feed URL:", error);
                    setFeedUrlCopied(false);
                  }
                }}
                style={{
                  padding: "8px 16px",
                  border: "1px solid #ccc",
                  borderRadius: "6px",
                  backgroundColor: "transparent",
                  cursor: "pointer",
                }}
              >
                {feedUrlCopied ? "Copied!" : "Copy feed URL"}
              </button>
            </div>
            <s-stack direction="block" gap="base">
              <s-paragraph>
                <strong>Last synced:</strong> {previewLastSynced}
              </s-paragraph>
              <s-paragraph>
                Preview of up to 100 variants from the latest
                synchronized Meta product feed.
              </s-paragraph>

              <input
                type="search"
                placeholder="Search products..."
                value={previewSearch}
                onChange={(event) => setPreviewSearch(event.target.value)}
                style={{
                  width: "100%",
                  padding: "10px",
                  border: "1px solid #ccc",
                  borderRadius: "6px",
                }}
              />

                <s-paragraph>
                  {sortedPreview.length === 0
                    ? "0 results found"
                    : `Showing ${previewStartIndex + 1}–${previewEndIndex} of ${sortedPreview.length} variants`}
                </s-paragraph>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: "16px",
                    alignItems: "start",
                  }}
                >
                  <div style={{ flex: "1 1 200px" }}>
                    <label
                      htmlFor="previewSort"
                      style={{ display: "block", marginBottom: "8px" }}
                    >
                      Sort products
                    </label>

                    <select
                      id="previewSort"
                      value={previewSort}
                      onChange={(event) => setPreviewSort(event.target.value)}
                      style={{ width: "100%", padding: "8px" }}
                    >
                      <option value="default">Default order</option>
                      <option value="price-asc">Price: Low to High</option>
                      <option value="price-desc">Price: High to Low</option>
                    </select>
                  </div>

                  <div style={{ flex: "1 1 200px" }}>
                    <label
                      htmlFor="previewAvailability"
                      style={{ display: "block", marginBottom: "8px" }}
                    >
                      Filter by availability
                    </label>

                    <select
                      id="previewAvailability"
                      value={previewAvailability}
                      onChange={(event) => setPreviewAvailability(event.target.value)}
                      style={{ width: "100%", padding: "8px" }}
                    >
                      <option value="all">All variants</option>
                      <option value="in stock">In stock</option>
                      <option value="out of stock">Out of stock</option>
                    </select>
                  </div>
                  </div>
                  <div>
                    <label style={{ display: "block", marginBottom: "8px", fontWeight: 600 }}>
                      CSV export columns
                    </label>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
                      {["id", "title", "price", "availability", "link", "image_link"].map(
                        (column) => (
                          <label
                            key={column}
                            style={{ display: "flex", alignItems: "center", gap: "6px" }}
                          >
                            <input
                              type="checkbox"
                              checked={previewCsvColumns.includes(column)}
                              onChange={(event) => {
                                setPreviewCsvColumns((current) =>
                                  event.target.checked
                                    ? [...current, column]
                                    : current.filter((item) => item !== column),
                                );
                              }}
                            />
                            {column}
                          </label>
                        ),
                      )}
                    </div>
                    <div style={{ marginTop: "12px" }}>
                      <button
                        type="button"
                        onClick={resetPreviewCsvColumns}
                        disabled={previewCsvColumns.length === 6}
                        style={{
                          padding: "8px 16px",
                          border: "1px solid #ccc",
                          borderRadius: "6px",
                          backgroundColor: "transparent",
                          cursor: previewCsvColumns.length === 6 ? "not-allowed" : "pointer",
                          opacity: previewCsvColumns.length === 6 ? 0.5 : 1,
                        }}
                      >
                        Reset columns
                      </button>
                    </div>
                  </div>
                  <s-paragraph>{previewExportInfo}</s-paragraph>
                  <s-paragraph>
                    Preview CSV includes up to 100 variants from the latest sync.
                    Use the public feed URL to access the complete Meta product feed.
                  </s-paragraph>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "flex-end",
                        alignItems: "center",
                        gap: "12px",
                        flexWrap: "wrap",
                      }}
                    >
                      <button
                      type="button"
                      style={{
                        padding: "8px 16px",
                        border: "1px solid #ccc",
                        borderRadius: "6px",
                        backgroundColor: "transparent",
                        cursor: "pointer",
                      }}
                      disabled={
                        previewSearch.trim() === "" &&
                        previewSort === "default" &&
                        previewAvailability === "all"
                      }
                      onClick={() => {
                        setPreviewSearch("");
                        setPreviewSort("default");
                        setPreviewAvailability("all");
                      }}
                    >
                      Clear filters
                    </button>
                    
                      <button
                        type="button"
                        onClick={resetPreview}
                        disabled={!isPreviewModified}
                        style={{
                          padding: "8px 16px",
                          border: "1px solid #ccc",
                          borderRadius: "6px",
                          backgroundColor: "transparent",
                          cursor: isPreviewModified ? "pointer" : "not-allowed",
                          opacity: isPreviewModified ? 1 : 0.5,
                        }}
                      >
                        Reset preview
                      </button>
                      <button
                        type="button"
                        onClick={downloadPreviewCsv}
                        disabled={sortedPreview.length === 0 || previewCsvColumns.length === 0}
                        style={{
                          padding: "8px 16px",
                          border: "1px solid #ccc",
                          borderRadius: "6px",
                          backgroundColor: "transparent",
                          cursor:
                            sortedPreview.length === 0 || previewCsvColumns.length === 0
                              ? "not-allowed"
                              : "pointer",
                          opacity:
                            sortedPreview.length === 0 || previewCsvColumns.length === 0
                              ? 0.5
                              : 1,
                        }}
                      >
                        {previewDownloadStarted
                          ? "Download started!"
                          : `Download preview CSV (${sortedPreview.length})`}
                      </button>
                    </div>
                  
                    <div>
                      <label
                        htmlFor="previewLimit"
                        style={{ display: "block", marginBottom: "8px" }}
                      >
                        Rows per page
                      </label>

                      <select
                        id="previewLimit"
                        value={previewLimit}
                        onChange={(event) => setPreviewLimit(Number(event.target.value))}
                        style={{ padding: "8px", minWidth: "120px" }}
                      >
                        <option value={5}>5 rows</option>
                        <option value={10}>10 rows</option>
                      </select>
                    </div>
              {feed.preview.length === 0 ? (
                <s-banner tone="info">
                  No products available in the feed preview.
                  Run Sync Now to generate the feed.
                </s-banner>
                
              ) : (
                <>
                  {filteredPreview.length === 0 && (
                    <s-paragraph>
                      No products found. Try a different search.
                    </s-paragraph>
                  )}
                <s-table>
                  <s-table-header-row>
                    <s-table-header>#</s-table-header>
                    <s-table-header>Image</s-table-header>
                    <s-table-header listSlot="primary">Product</s-table-header>
                    <s-table-header>Price</s-table-header>
                    <s-table-header>Availability</s-table-header>
                  </s-table-header-row>

                  <s-table-body>
                    {paginatedPreview.map((item, index) => (
                      <s-table-row key={`${item.id}-${index}`}>
                        <s-table-cell>{previewStartIndex + index + 1}</s-table-cell>
                        <s-table-cell>
                          {item.image_link ? (
                            <img
                              src={item.image_link}
                              alt={item.title}
                              width="48"
                              height="48"
                              style={{
                                objectFit: "cover",
                                borderRadius: "6px",
                              }}
                            />
                          ) : (
                            <span>No image</span>
                          )}
                        </s-table-cell>

                        <s-table-cell>
                          {item.link ? (
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {item.title}
                            </a>
                          ) : (
                            item.title
                          )}
                        </s-table-cell>

                        <s-table-cell>
                          {item.price}
                        </s-table-cell>

                        <s-table-cell>
                          <s-badge
                            tone={
                              item.availability === "in stock"
                                ? "success"
                                : "warning"
                            }
                          >
                            {item.availability}
                          </s-badge>
                        </s-table-cell>
                      </s-table-row>
                    ))}
                  </s-table-body>
                </s-table>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "12px",
                  }}
                >
                  <button
                    style={{
                      padding: "8px 16px",
                      border: "1px solid #ccc",
                      borderRadius: "6px",
                      backgroundColor: "transparent",
                      cursor: currentPreviewPage === 1 ? "not-allowed" : "pointer",
                      opacity: currentPreviewPage === 1 ? 0.5 : 1,
                    }}
                    type="button"
                    disabled={currentPreviewPage === 1}
                    onClick={() => setPreviewPage(currentPreviewPage - 1)}
                  >
                    Previous
                  </button>

                  <span>
                    Page {currentPreviewPage} of {totalPreviewPages}
                  </span>

                  <button
                    type="button"
                    style={{
                      padding: "8px 16px",
                      border: "1px solid #ccc",
                      borderRadius: "6px",
                      backgroundColor: "transparent",
                      cursor:
                        currentPreviewPage === totalPreviewPages
                          ? "not-allowed"
                          : "pointer",
                      opacity: currentPreviewPage === totalPreviewPages ? 0.5 : 1,
                    }}
                    disabled={currentPreviewPage === totalPreviewPages}
                    onClick={() => setPreviewPage(currentPreviewPage + 1)}
                  >
                    Next
                  </button>
                </div>
                </>
              )}
            </s-stack>
          </s-section>
        )}

      {feed && (
        <s-section heading="Sync History">
          <s-stack direction="block" gap="base">
            <s-paragraph>
              Last sync:{" "}
              {feed.lastSyncAt
                ? new Date(feed.lastSyncAt).toISOString()
                : "Never"}
            </s-paragraph>

            <s-paragraph>
              Products: {feed.productCount}
            </s-paragraph>

            {feed.syncLogs.length === 0 ? (
              <s-paragraph>
                No synchronization history yet.
              </s-paragraph>
            ) : (
              <s-table>
                <s-table-header-row>
                  <s-table-header>Status</s-table-header>
                  <s-table-header>Products</s-table-header>
                  <s-table-header>Started</s-table-header>
                </s-table-header-row>

                <s-table-body>
                  {feed.syncLogs.map((log) => (
                    <s-table-row key={log.id}>
                      <s-table-cell>
                        {log.status}
                      </s-table-cell>

                      <s-table-cell>
                        {log.productCount}
                      </s-table-cell>

                      <s-table-cell>
                        {new Date(log.startedAt).toISOString()}
                      </s-table-cell>
                    </s-table-row>
                  ))}
                </s-table-body>
              </s-table>
            )}
          </s-stack>
        </s-section>
      )}
    </s-page>
  );
}
