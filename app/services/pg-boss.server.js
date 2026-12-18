import { PgBoss } from "pg-boss";

let bossPromise;

export function getBoss() {
  if (!bossPromise) {
    bossPromise = (async () => {
      const boss = new PgBoss({
        connectionString: process.env.DATABASE_URL,
      });

      boss.on("error", (error) => {
        console.error("pg-boss error:", error);
      });

        await boss.start();

        await boss.createQueue("sync-feed", {
        retryLimit: 3,
        retryDelay: 30,
        retryBackoff: true,
        });

        return boss;
    })().catch((error) => {
      bossPromise = undefined;
      throw error;
    });
  }

  return bossPromise;
}
