export async function getProductStats(admin) {
  const response = await admin.graphql(`
    #graphql
    query GetProductStats {
      total: productsCount(limit: null) {
        count
      }
      active: productsCount(
        limit: null
        query: "status:active"
      ) {
        count
      }
    }
  `);

  const result = await response.json();

  if (result.errors || !result.data) {
    throw new Error(
      `Failed to fetch product stats: ${JSON.stringify(
        result.errors || "Missing data"
      )}`
    );
  }

  return {
    totalProducts: result.data.total.count,
    activeProducts: result.data.active.count,
  };
}
