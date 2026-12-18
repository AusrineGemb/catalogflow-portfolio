
export function validateFeedProducts(products) {
  const issues = [];

  for (const product of products) {
    if (product.status !== "ACTIVE") {
      continue;
    }

    if (!product.description?.trim()) {
      issues.push({
        productId: product.id,
        productTitle: product.title,
        severity: "WARNING",
        code: "MISSING_DESCRIPTION",
        message: "Product description is missing.",
      });
    }

    for (const variant of product.variants.nodes) {
      const imageUrl =
        variant.image?.url || product.featuredImage?.url;

      if (!imageUrl) {
        issues.push({
          productId: product.id,
          productTitle: product.title,
          variantId: variant.id,
          severity: "WARNING",
          code: "MISSING_IMAGE",
          message: "Product variant has no image.",
        });
      }

      const price = Number(variant.price);

      if (!Number.isFinite(price) || price <= 0) {
        issues.push({
          productId: product.id,
          productTitle: product.title,
          variantId: variant.id,
          severity: "ERROR",
          code: "INVALID_PRICE",
          message: "Product variant price must be greater than zero.",
        });
      }
    }
  }

  return {
    warningCount: issues.filter(
      (issue) => issue.severity === "WARNING"
    ).length,
    errorCount: issues.filter(
      (issue) => issue.severity === "ERROR"
    ).length,
    issues,
  };
}
