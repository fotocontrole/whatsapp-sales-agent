// Decides WHEN to reply. What to say is the `generateReply` function's job, so
// this file has no model or WhatsApp dependency and can be tested without either.
export class SalesAgent {
  #timers = new Map();
  #running = new Map();

  constructor({ store, generateReply, sendMessage, notifyTeam, debounceMs = 4000, maxAttempts = 3 }) {
    Object.assign(this, { store, generateReply, sendMessage, notifyTeam, debounceMs, maxAttempts });
  }

  // Returns what happened, so the webhook can log it.
  receive({ id, contactId, text, fromMe = false }) {
    if (!this.store.claimMessage(id)) return "duplicate";

    // A message sent from the business number by a person: the agent steps aside.
    if (fromMe) {
      this.store.conversation(contactId).humanTookOver = true;
      this.store.addOutbound(contactId, text);
      clearTimeout(this.#timers.get(contactId));
      return "human_took_over";
    }

    const conversation = this.store.addInbound(contactId, text);
    if (conversation.humanTookOver) return "ignored_human_active";

    // People send one thought in several messages. Wait for a pause.
    clearTimeout(this.#timers.get(contactId));
    this.#timers.set(contactId, setTimeout(() => this.reply(contactId), this.debounceMs));
    return "scheduled";
  }

  // One reply at a time per contact.
  reply(contactId) {
    const previous = this.#running.get(contactId) ?? Promise.resolve();
    const next = previous.then(() => this.#reply(contactId)).catch(async (error) => {
      // Never leave a lead waiting in silence: a person needs to know.
      await this.notifyTeam({ contactId, reason: `Agent failed: ${error.message}` });
    });
    this.#running.set(contactId, next);
    return next;
  }

  async #reply(contactId) {
    const conversation = this.store.conversation(contactId);

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      if (conversation.humanTookOver || conversation.messages.at(-1)?.role !== "user") return;

      const version = conversation.version;
      const actions = [];
      const text = await this.generateReply(structuredClone(conversation.messages), actions);

      if (conversation.humanTookOver) return;

      // The lead wrote again while the model was thinking: this answer is stale.
      // On the last attempt it is sent anyway, so a fast typist still gets a reply.
      if (conversation.version !== version && attempt < this.maxAttempts) continue;

      // Side effects run only for the reply that is really sent, never for a
      // discarded draft. Otherwise one lead would trigger several team alerts.
      for (const action of actions) await this.#apply(contactId, action);
      if (text) {
        await this.sendMessage(contactId, text);
        this.store.addOutbound(contactId, text);
      }
      return;
    }
  }

  async #apply(contactId, action) {
    const conversation = this.store.conversation(contactId);
    if (action.type === "tag") conversation.tags.add(action.tag);
    if (action.type === "handoff") {
      await this.notifyTeam({ contactId, reason: action.reason });
      conversation.humanTookOver = true;
    }
  }
}
