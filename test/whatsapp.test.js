import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { isValidSignature, parseWebhook } from "../src/whatsapp.js";

test("accepts only bodies signed with the app secret", () => {
  const signature = "sha256=" + createHmac("sha256", "secret").update("{}").digest("hex");
  assert.equal(isValidSignature("{}", signature, "secret"), true);
  assert.equal(isValidSignature('{"a":1}', signature, "secret"), false);
  assert.equal(isValidSignature("{}", undefined, "secret"), false);
});

test("reads text messages and echoes, skips the rest", () => {
  const value = {
    statuses: [{ id: "s1" }],
    messages: [
      { id: "1", from: "lead", type: "text", text: { body: "hi" } },
      { id: "2", from: "lead", type: "sticker" },
    ],
    message_echoes: [{ id: "3", to: "lead", type: "text", text: { body: "hello" } }],
  };
  assert.deepEqual(parseWebhook({ entry: [{ changes: [{ value }] }] }), [
    { id: "1", contactId: "lead", text: "hi" },
    { id: "3", contactId: "lead", text: "hello", fromMe: true },
  ]);
  assert.deepEqual(parseWebhook({}), []);
});
