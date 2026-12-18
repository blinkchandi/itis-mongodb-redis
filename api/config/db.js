import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";
import { hashPassword } from "./security.js";

let client;
let database;

export async function connectDatabase(uri, dbName) {
  client = new MongoClient(uri, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5000
  });
  await client.connect();
  database = client.db(dbName);
  return database;
}

export function getDatabase() {
  if (!database) {
    throw new Error("MongoDB n'est pas initialise");
  }
  return database;
}

export async function closeDatabase() {
  if (client) {
    await client.close();
  }
}

export async function seedUsers(db) {
  const dirname = path.dirname(fileURLToPath(import.meta.url));
  const users = JSON.parse(
    fs.readFileSync(path.join(dirname, "..", "..", "data", "users.json"), "utf8")
  );
  for (const user of users) {
    await db.collection("users").updateOne(
      { id: user.id },
      {
        $set: {
          ...user,
          login: user.email,
          password_hash: hashPassword("QueenBee123!")
        },
        $setOnInsert: { created_at: new Date() }
      },
      { upsert: true }
    );
  }
}

export async function logRejectedDocument(req, reason, details = {}) {
  const db = getDatabase();
  await db.collection("rejected_documents").insertOne({
    occurred_at: new Date(),
    route: req.originalUrl,
    method: req.method,
    reason,
    payload_hash: crypto
      .createHash("sha256")
      .update(JSON.stringify(req.body || {}))
      .digest("hex"),
    details
  });
}
