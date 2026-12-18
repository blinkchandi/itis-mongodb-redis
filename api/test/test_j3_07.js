import Redis from "ioredis";
import "dotenv/config";
import net from "node:net";

const noAuthResponse = await new Promise((resolve, reject) => {
  const socket = net.createConnection({
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: Number(process.env.REDIS_PORT || 6379)
  });
  socket.once("error", reject);
  socket.once("connect", () => {
    socket.write("*1\r\n$4\r\nPING\r\n");
  });
  socket.once("data", (data) => {
    socket.destroy();
    resolve(data.toString());
  });
});

const noAuthDenied = noAuthResponse.includes("NOAUTH");

const appRedis = new Redis(process.env.REDIS_URI);
await appRedis.set("security:test", "ok", "EX", 30);
const allowed = await appRedis.get("security:test");

let adminDenied = false;
try {
  await appRedis.flushall();
} catch (error) {
  adminDenied = error.message.includes("NOPERM");
}

await appRedis.del("security:test");
await appRedis.quit();

if (!noAuthDenied || allowed !== "ok" || !adminDenied) {
  throw new Error("Verification ACL J3-07 echoue");
}

console.log("J3-07 Redis securise: OK");
console.log("Sans mot de passe: NOAUTH");
console.log("Utilisateur app: PING/GET/SET autorises");
console.log("FLUSHALL: NOPERM");
