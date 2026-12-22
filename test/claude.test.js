import test from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { createReplyGenerator } from "../src/claude.js";

// Runs the real SDK tool loop against canned HTTP responses.
function fakeClient(replies) {
  const requests = [];
  const client = new Anthropic({
    apiKey: "test",
    maxRetries: 0,
    fetch: async (url, init) => {
      requests.push(JSON.parse(init.body));
      const { content, stop_reason } = replies.shift();
      return new Response(
        JSON.stringify({
          id: "msg", type: "message", role: "assistant", model: "claude-opus-5-6",
          content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
        }),
        { headers: { "content-type": "application/json" } },
      );
    },
  });
  return { client, requests };
}

const messages = [{ role: "user", content: "How much?" }];

test("records tool calls as actions and returns the final text", async () => {
  const { client, requests } = fakeClient([
    { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "tag_lead", input: { tag: "price_question" } }] },
    { stop_reason: "end_turn", content: [{ type: "text", text: "It is US$ 97." }] },
  ]);
  const actions = [];
  const text = await createReplyGenerator({ offer: "Price: US$ 97", client })(messages, actions);
  assert.equal(text, "It is US$ 97.");
  assert.deepEqual(actions, [{ type: "tag", tag: "price_question" }]);
  assert.equal(requests.length, 2);
  assert.match(requests[0].system, /Price: US\$ 97/);
});

test("rejects a tag outside the list", async () => {
  const { client } = fakeClient([
    { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "tag_lead", input: { tag: "vip" } }] },
    { stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] },
  ]);
  const actions = [];
  await createReplyGenerator({ offer: "x", client })(messages, actions);
  assert.deepEqual(actions, []);
});

test("does not send a refused or truncated answer", async () => {
  for (const stop_reason of ["refusal", "max_tokens"]) {
    const { client } = fakeClient([{ stop_reason, content: [{ type: "text", text: "partial" }] }]);
    await assert.rejects(createReplyGenerator({ offer: "x", client })(messages, []), new RegExp(stop_reason));
  }
});
