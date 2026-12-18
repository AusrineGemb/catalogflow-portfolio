export async function getShopifyCollections(admin) {
  const collections = [];
  let cursor = null;

  do {
    const response = await admin.graphql(
      `#graphql
      query FeedCollections($cursor: String) {
        collections(first: 50, after: $cursor) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            id
            title
            handle
          }
        }
      }`,
      {
        variables: { cursor },
      }
    );

    if (!response.ok) {
      throw new Error(
        "Shopify collections API request failed"
      );
    }

    const result = await response.json();

    if (result.errors || !result.data) {
      throw new Error(
        JSON.stringify(
          result.errors || "Missing collections data"
        )
      );
    }

    const connection = result.data.collections;

    collections.push(...connection.nodes);

    if (collections.length > 1000) {
      throw new Error(
        "Too many collections for this MVP"
      );
    }

    if (!connection.pageInfo.hasNextPage) {
      return collections;
    }

    cursor = connection.pageInfo.endCursor;

    if (!cursor) {
      throw new Error(
        "Missing collections pagination cursor"
      );
    }
  } while (true);
}
