import { useEffect } from "react";
import { useSearchParams } from "react-router";

export default function ExitIframe() {
  const [searchParams] = useSearchParams();

  useEffect(() => {
    const destination = searchParams.get("exitIframe");

    if (destination) {
      window.open(destination, "_top");
    }
  }, [searchParams]);

  return <p>Redirecting to Shopify...</p>;
}
