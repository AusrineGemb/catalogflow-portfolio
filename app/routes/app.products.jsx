import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  const response = await admin.graphql(`
    #graphql
    query GetProducts {
      products(first: 50) {
        nodes {
          id
          title
          status
          featuredImage {
            url
          }
          variants(first: 1) {
            nodes {
              price
              inventoryQuantity
            }
          }
        }
      }
    }
  `);

  const result = await response.json();

  if (result.errors) {
    throw new Response("Shopify API error", { status: 502 });
  }

  return {
    products: result.data.products.nodes,
  };
};

export default function ProductsPage() {
  const { products } = useLoaderData();

  return (
    <s-page heading="Products">
      <s-section heading="Shopify products">
        <s-paragraph>
          Loaded products: {products.length}
        </s-paragraph>

        <s-table>
          <s-table-header-row>
            <s-table-header>Product</s-table-header>
            <s-table-header>Price</s-table-header>
            <s-table-header>Inventory</s-table-header>
            <s-table-header>Status</s-table-header>
          </s-table-header-row>

          <s-table-body>
            {products.map((product) => {
              const variant = product.variants.nodes[0];

              return (
                <s-table-row key={product.id}>
                  <s-table-cell>{product.title}</s-table-cell>
                  <s-table-cell>
                    {variant?.price ?? "—"}
                  </s-table-cell>
                  <s-table-cell>
                    {variant?.inventoryQuantity ?? "—"}
                  </s-table-cell>
                  <s-table-cell>{product.status}</s-table-cell>
                </s-table-row>
              );
            })}
          </s-table-body>
        </s-table>
      </s-section>
    </s-page>
  );
}
