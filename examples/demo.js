// Offline demo: scripted replies instead of the Claude API, so no key is needed.
import { SalesAgent } from "../src/agent.js";
import { MemoryStore } from "../src/store.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let calls = 0;

const agent = new SalesAgent({
  store: new MemoryStore(),
  debounceMs: 200,
  generateReply: async (messages, actions) => {
    const call = ++calls;
    console.log(`  [model] draft ${call} started, reading ${messages.length} message(s)`);
    await wait(400);
    actions.push({ type: "tag", tag: "price_question" });
    return `(draft ${call}) It is US$ 97 and you get one year of access.`;
  },
  sendMessage: async (to, text) => console.log(`  [sent to ${to}] ${text}`),
  notifyTeam: async ({ reason }) => console.log(`  [team] ${reason}`),
});

const receive = (event) => console.log(`${event.id} "${event.text}" ->`, agent.receive(event));

receive({ id: "m1", contactId: "lead", text: "hi" });
receive({ id: "m2", contactId: "lead", text: "how much is it?" });
receive({ id: "m2", contactId: "lead", text: "how much is it?" }); // webhook retry
await wait(350); // draft 1 is running
receive({ id: "m3", contactId: "lead", text: "and how long is the access?" });
await wait(1200);
receive({ id: "m4", contactId: "lead", text: "Hi, Ana from the team here!", fromMe: true });
receive({ id: "m5", contactId: "lead", text: "great, thanks" });
