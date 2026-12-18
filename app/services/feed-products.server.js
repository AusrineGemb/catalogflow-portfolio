
async function graphqlWithRetry(admin, query, options) {
  const maxAttempts = 6;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await admin.graphql(query, options);

      if (response.status === 429) {
        throw new Error("THROTTLED");
      }

      const result = await response.json();

      if (
        result.errors?.some(
          (error) => error.extensions?.code === "THROTTLED"
        )
      ) {
        throw new Error("THROTTLED");
      }

      if (!response.ok || result.errors?.length) {
        throw new Error(
          JSON.stringify(
            result.errors || {
              status: response.status,
            }
          )
        );
      }

      return result;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : String(error);

      const throttled =
        /throttled|too many requests/i.test(message) ||
        Number(error?.response?.status) === 429 ||
        Number(error?.response?.code) === 429 ||
        error?.body?.errors?.graphQLErrors?.some(
          (item) => item.extensions?.code === "THROTTLED"
        );

      if (!throttled || attempt === maxAttempts - 1) {
        throw error;
      }

      const delay = Math.min(1000 * 2 ** attempt, 16000);

      console.warn("Shopify API throttled:", {
        attempt: attempt + 1,
        retryInMs: delay,
      });

      await new Promise((resolve) =>
        setTimeout(resolve, delay)
      );
    }
  }
}

async function loadRemainingPages(admin, product, field) {
  const connection = product[field];

  const query =
    field === "variants"
      ? `#graphql
        query ProductVariants($id: ID!, $cursor: String) {
          product(id: $id) {
            variants(first: 250, after: $cursor) {
              pageInfo {
                hasNextPage
                endCursor
              }
              nodes {
                id
                title
                price
                availableForSale
                image {
                  url
                }
              }
            }
          }
        }`
      : `#graphql
        query ProductCollections($id: ID!, $cursor: String) {
          product(id: $id) {
            collections(first: 100, after: $cursor) {
              pageInfo {
                hasNextPage
                endCursor
              }
              nodes {
                id
              }
            }
          }
        }`;

  while (connection.pageInfo.hasNextPage) {
    const cursor = connection.pageInfo.endCursor;

    if (!cursor) {
      throw new Error(`Missing ${field} pagination cursor`);
    }

    const result = await graphqlWithRetry(admin, query, {
      variables: {
        id: product.id,
        cursor,
      },
    });

    const nextPage = result.data?.product?.[field];

    if (!nextPage) {
      throw new Error(`Invalid product ${field} response`);
    }

    if (
      nextPage.pageInfo.hasNextPage &&
      nextPage.pageInfo.endCursor === cursor
    ) {
      throw new Error(`Repeated ${field} pagination cursor`);
    }

    connection.nodes.push(...nextPage.nodes);
    connection.pageInfo = nextPage.pageInfo;
  }
}

export async function getFeedProducts(
  admin,
  {
    productLimit = Infinity,
    collectionFilterMode = "ALL",
    selectedCollectionIds = [],
    includeOutOfStock = true,
  } = {}
) {
  const products = [];
  const selectedIds = new Set(selectedCollectionIds);

  let cursor = null;
  let currencyCode = null;
  let shopDomain = null;

  do {
    const result = await graphqlWithRetry(
      admin,
      `#graphql
      query FeedProducts($cursor: String) {
        shop {
          currencyCode
          primaryDomain {
            url
          }
        }
        products(
          first: 20
          after: $cursor
          query: "status:active"
        ) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            id
            title
            description
            handle
            status
            featuredImage {
              url
            }
            collections(first: 10) {
              pageInfo {
                hasNextPage
                endCursor
              }
              nodes {
                id
              }
            }
            variants(first: 10) {
              pageInfo {
                hasNextPage
                endCursor
              }
              nodes {
                id
                title
                price
                availableForSale
                image {
                  url
                }
              }
            }
          }
        }
      }`,
      { variables: { cursor } }
    );

    if (!result.data?.products || !result.data?.shop) {
      throw new Error("Missing Shopify product or shop data");
    }

    currencyCode = result.data.shop.currencyCode;

    shopDomain = new URL(
      result.data.shop.primaryDomain.url
    ).host;

    const connection = result.data.products;

    for (const product of connection.nodes) {
      if (product.status !== "ACTIVE") {
        continue;
      }

      if (collectionFilterMode === "SELECTED") {
        await loadRemainingPages(
          admin,
          product,
          "collections"
        );

        const matchesCollection =
          product.collections.nodes.some((collection) =>
            selectedIds.has(collection.id)
          );

        if (!matchesCollection) {
          continue;
        }
      }

      await loadRemainingPages(
        admin,
        product,
        "variants"
      );

      const hasEligibleVariant =
        product.variants.nodes.some(
          (variant) =>
            includeOutOfStock || variant.availableForSale
        );

      if (!hasEligibleVariant) {
        continue;
      }

      products.push(product);

      if (products.length >= productLimit) {
        return {
          products,
          currencyCode,
          shopDomain,
        };
      }
    }

    if (!connection.pageInfo.hasNextPage) {
      return {
        products,
        currencyCode,
        shopDomain,
      };
    }

    const nextCursor = connection.pageInfo.endCursor;

    if (!nextCursor) {
      throw new Error("Missing product pagination cursor");
    }

    if (nextCursor === cursor) {
      throw new Error("Repeated product pagination cursor");
    }

    cursor = nextCursor;
  } while (true);
}
