
const CSV_FIELDS = [
  "id",
  "title",
  "description",
  "availability",
  "condition",
  "price",
  "link",
  "image_link",
];

function escapeCsv(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}


export function generateMetaCsv(products, options) {
  const {
    shopDomain,
    currencyCode,
    includeOutOfStock = true,
  } = options;

  const rows = [CSV_FIELDS];

  for (const product of products) {
    if (product.status !== "ACTIVE") {
      continue;
    }

    for (const variant of product.variants.nodes) {
     
      if (!includeOutOfStock && !variant.availableForSale) {
        continue;
      }

      const title =
        variant.title === "Default Title"
          ? product.title
          : `${product.title} - ${variant.title}`;

      const availability = variant.availableForSale
        ? "in stock"
        : "out of stock";

      const url = new URL(
        `/products/${encodeURIComponent(product.handle)}`,
        `https://${shopDomain}`
      );

      if (variant.id) {
        url.searchParams.set(
          "variant",
          variant.id.split("/").pop()
        );
      }

      rows.push([
        variant.id.split("/").pop(),
        title,
        product.description || product.title,
        availability,
        "new",
        `${variant.price} ${currencyCode}`,
        url.toString(),
        variant.image?.url ||
          product.featuredImage?.url ||
          "",
      ]);
    }
  }

  return (
    "\uFEFF" +
    rows
      .map((row) => row.map(escapeCsv).join(","))
      .join("\r\n")
  );
}

