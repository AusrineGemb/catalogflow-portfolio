import { randomBytes } from "node:crypto";
import db from "../db.server";

export async function getOrCreateMetaFeed(shop) {
  const existingFeed = await db.productFeed.findFirst({
    where: {
      shop,
      name: "Meta Product Feed",
    },
  });

  if (existingFeed) {
    return existingFeed;
  }

  return db.productFeed.create({
    data: {
      shop,
      name: "Meta Product Feed",
      token: randomBytes(32).toString("hex"),
      status: "ACTIVE",
    },
  });
}

export async function getFeedByToken(token) {
  return db.productFeed.findUnique({
    where: { token },
  });
}
