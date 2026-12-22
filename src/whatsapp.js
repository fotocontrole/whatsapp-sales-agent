import { createHmac, timingSafeEqual } from "node:crypto";

// Meta signs every webhook body with the app secret.
export function isValidSignature(rawBody, header, appSecret) {
  if (!header) return false;
  const expected = Buffer.from("sha256=" + createHmac("sha256", appSecret).update(rawBody).digest("hex"));
  const received = Buffer.from(header);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

// Keeps text messages only. Delivery receipts, reactions and media are skipped.
export function parseWebhook(payload) {
  const events = [];
  for (const entry of payload.entry ?? []) {
    for (const { value = {} } of entry.changes ?? []) {
      for (const m of value.messages ?? []) {
        if (m.type === "text") events.push({ id: m.id, contactId: m.from, text: m.text.body });
      }
      // Sent by a person from the WhatsApp Business app (coexistence mode).
      for (const m of value.message_echoes ?? []) {
        if (m.type === "text") events.push({ id: m.id, contactId: m.to, text: m.text.body, fromMe: true });
      }
    }
  }
  return events;
}

export function createSender({ token, phoneNumberId, apiVersion }) {
  return async function sendMessage(to, body) {
    const response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body } }),
    });
    if (!response.ok) throw new Error(`WhatsApp API returned ${response.status}`);
  };
}
