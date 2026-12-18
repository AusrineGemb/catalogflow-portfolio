
import { getFeedByToken } from "../services/feeds.server";

export async function loader({ params }) {
  const token = params.token;

  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    return new Response("Feed not found", {
      status: 404,
    });
  }

  const feed = await getFeedByToken(token);

  if (!feed || feed.status !== "ACTIVE") {
    return new Response("Feed not found", {
      status: 404,
    });
  }

  if (feed.csvContent === null) {
    return new Response("Feed not generated yet", {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  }

  return new Response(feed.csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'inline; filename="meta-feed.csv"',
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

