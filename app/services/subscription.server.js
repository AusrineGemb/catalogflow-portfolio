import db from "../db.server";

export async function withSubscriptionLock(shop, callback) {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`
        SELECT 1::int AS locked
        FROM pg_advisory_xact_lock(
          hashtextextended(${shop}::text, 0)
        )
      `;

      return await callback(tx);
    },
    {
      maxWait: 10000,
      timeout: 30000,
    }
  );
}