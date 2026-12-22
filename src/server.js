import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { SalesAgent } from "./agent.js";
import { MemoryStore } from "./store.js";
import { createReplyGenerator } from "./claude.js";
import { createSender, isValidSignature, parseWebhook } from "./whatsapp.js";

const required = ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_API_VERSION", "META_APP_SECRET", "VERIFY_TOKEN"];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(", ")}`);
  process.exit(1);
}
const env = process.env;

const agent = new SalesAgent({
  store: new MemoryStore(),
  generateReply: createReplyGenerator({ offer: readFileSync(env.OFFER_FILE ?? "examples/offer.md", "utf8") }),
  sendMessage: createSender({
    token: env.WHATSAPP_TOKEN,
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
    apiVersion: env.WHATSAPP_API_VERSION,
  }),
  notifyTeam: async ({ contactId, reason }) => console.log(`[team] ${contactId}: ${reason}`),
});

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname !== "/webhook") return res.writeHead(404).end();

  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.verify_token") === env.VERIFY_TOKEN;
    return res.writeHead(ok ? 200 : 403).end(ok ? url.searchParams.get("hub.challenge") : "");
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const rawBody = Buffer.concat(chunks);
  if (!isValidSignature(rawBody, req.headers["x-hub-signature-256"], env.META_APP_SECRET)) {
    return res.writeHead(401).end();
  }

  // Acknowledge first: Meta resends the event when the answer takes too long.
  res.writeHead(200).end();
  try {
    for (const event of parseWebhook(JSON.parse(rawBody))) {
      console.log(event.id, agent.receive(event));
    }
  } catch (error) {
    console.error("Could not process webhook:", error.message);
  }
}).listen(env.PORT ?? 3000, () => console.log(`Listening on port ${env.PORT ?? 3000}`));
