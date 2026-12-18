import { MongoClient } from "mongodb";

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
