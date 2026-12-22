import test from "node:test";
import assert from "node:assert/strict";
import { SalesAgent } from "../src/agent.js";
import { MemoryStore } from "../src/store.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function setup(generateReply, options = {}) {
  const sent = [];
  const alerts = [];
  const store = new MemoryStore();
  const agent = new SalesAgent({
    store,
    generateReply,
    debounceMs: 10,
    sendMessage: async (to, text) => sent.push(text),
    notifyTeam: async ({ reason }) => alerts.push(reason),
    ...options,
  });
  return { agent, store, sent, alerts };
}

test("ignores a webhook delivered twice", async () => {
  const { agent, store, sent } = setup(async () => "hello");
  assert.equal(agent.receive({ id: "1", contactId: "a", text: "hi" }), "scheduled");
  assert.equal(agent.receive({ id: "1", contactId: "a", text: "hi" }), "duplicate");
  await wait(40);
  assert.deepEqual(sent, ["hello"]);
  assert.equal(store.conversation("a").messages.length, 2);
});

test("answers a burst of messages once", async () => {
  let seen;
  const { agent, sent } = setup(async (messages) => ((seen = messages.length), "one answer"));
  for (const id of ["1", "2", "3"]) agent.receive({ id, contactId: "a", text: id });
  await wait(40);
  assert.equal(seen, 3);
  assert.deepEqual(sent, ["one answer"]);
});

test("drops a stale draft and its side effects", async () => {
  let calls = 0;
  const { agent, sent, alerts } = setup(async (messages, actions) => {
    const call = ++calls;
    actions.push({ type: "handoff", reason: `draft ${call}` });
    await wait(40);
    return `draft ${call}`;
  });
  agent.receive({ id: "1", contactId: "a", text: "hi" });
  await wait(25);
  agent.receive({ id: "2", contactId: "a", text: "wait, one more thing" });
  await wait(150);
  assert.deepEqual(sent, ["draft 2"]);
  assert.deepEqual(alerts, ["draft 2"]);
});

test("still answers someone who never stops typing", async () => {
  let id = 0;
  const { agent, sent } = setup(
    async () => {
      agent.receive({ id: `x${++id}`, contactId: "a", text: "more" });
      return "answer";
    },
    { debounceMs: 10_000, maxAttempts: 3 },
  );
  agent.store.addInbound("a", "hi");
  await agent.reply("a");
  assert.equal(id, 3);
  assert.deepEqual(sent, ["answer"]);
  agent.receive({ id: "stop", contactId: "a", text: "", fromMe: true }); // clears the timer
});

test("stays quiet once a person takes over, even mid-draft", async () => {
  const { agent, sent } = setup(async () => (await wait(30), "too late"));
  agent.receive({ id: "1", contactId: "a", text: "hi" });
  await wait(20);
  assert.equal(agent.receive({ id: "2", contactId: "a", text: "Ana here", fromMe: true }), "human_took_over");
  assert.equal(agent.receive({ id: "3", contactId: "a", text: "hi Ana" }), "ignored_human_active");
  await wait(60);
  assert.deepEqual(sent, []);
});

test("tells the team when the model fails", async () => {
  const { agent, sent, alerts } = setup(async () => {
    throw new Error("overloaded");
  });
  agent.receive({ id: "1", contactId: "a", text: "hi" });
  await wait(40);
  assert.deepEqual(sent, []);
  assert.deepEqual(alerts, ["Agent failed: overloaded"]);
});
