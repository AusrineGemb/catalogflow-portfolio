import { authenticate } from "../shopify.server";
import { generateMetaCsv } from "../services/meta-feed.server";

export async function loader({ request }) {
  const { admin, session } =
    await authenticate.admin(request);

  const products = [];
  let cursor = null;
  let hasNextPage = true;
  let currencyCode = "USD";

  while (hasNextPage) {
    const response = await admin.graphql(
      `#graphql
      query ExportProducts($cursor: String) {
        shop {
          currencyCode
        }
        products(
          first: 50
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
            variants(first: 250) {
              pageInfo {
                hasNextPage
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

    const result = await response.json();

    if (result.errors || !result.data) {
      throw new Error(
        JSON.stringify(result.errors || "Missing data")
      );
    }

    currencyCode = result.data.shop.currencyCode;

    const connection = result.data.products;

    for (const product of connection.nodes) {
      if (product.variants.pageInfo.hasNextPage) {
        throw new Error(
          `Product ${product.id} has more than 250 variants. ` +
          "Variant pagination is required."
        );
      }
    }

    products.push(...connection.nodes);

    hasNextPage = connection.pageInfo.hasNextPage;
    cursor = connection.pageInfo.endCursor;
  }

  const csv = generateMetaCsv(products, {
    shopDomain: session.shop,
    currencyCode,
  });

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="meta-product-feed.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
