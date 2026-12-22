// In-memory store. Each method is the seam where a real database would go:
// the comments say what has to be atomic once more than one process is running.
export class MemoryStore {
  #seen = new Set();
  #conversations = new Map();

  // SQL equivalent: INSERT ... ON CONFLICT DO NOTHING, and check the row count.
  claimMessage(id) {
    if (this.#seen.has(id)) return false;
    this.#seen.add(id);
    return true;
  }

  conversation(contactId) {
    if (!this.#conversations.has(contactId)) {
      this.#conversations.set(contactId, {
        contactId,
        messages: [],
        tags: new Set(),
        version: 0, // bumped on every inbound message, used to spot stale replies
        humanTookOver: false,
      });
    }
    return this.#conversations.get(contactId);
  }

  addInbound(contactId, text) {
    const conversation = this.conversation(contactId);
    conversation.messages.push({ role: "user", content: text });
    conversation.version += 1;
    return conversation;
  }

  addOutbound(contactId, text) {
    this.conversation(contactId).messages.push({ role: "assistant", content: text });
  }
}
