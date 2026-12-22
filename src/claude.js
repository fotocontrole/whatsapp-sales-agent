import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

export const TAGS = ["interested", "price_question", "ready_to_buy", "not_a_fit"];

// The tools only record what the model wants to do. SalesAgent applies the
// actions after it knows the reply will be sent.
export function buildTools(actions) {
  return [
    betaZodTool({
      name: "tag_lead",
      description: "Record where this lead is in the buying process. Use it when the stage becomes clear.",
      inputSchema: z.object({ tag: z.enum(TAGS) }),
      run: async ({ tag }) => {
        actions.push({ type: "tag", tag });
        return "Tag recorded.";
      },
    }),
    betaZodTool({
      name: "hand_off_to_human",
      description:
        "Bring in a person. Use it when the lead asks for one, complains, or asks something the offer details do not answer.",
      inputSchema: z.object({ reason: z.string().describe("One sentence for the sales team") }),
      run: async ({ reason }) => {
        actions.push({ type: "handoff", reason });
        return "The team will be notified. Tell the lead that a person will continue.";
      },
    }),
  ];
}

export function createReplyGenerator({ offer, client = new Anthropic(), model = "claude-opus-5-6" }) {
  const system = `You answer sales inquiries on WhatsApp for the business below.

Reply in the lead's language, in one short message, the way a helpful salesperson would type. Ask at most one question at a time.

Use only facts from the offer details. If the answer is not there, hand off to a person instead of guessing. Never invent prices, discounts or deadlines. If the lead asks whether you are an AI, say yes.

<offer>
${offer}
</offer>`;

  return async function generateReply(messages, actions) {
    const final = await client.beta.messages.toolRunner({
      model,
      max_tokens: 16000,
      max_iterations: 5,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      tools: buildTools(actions),
      messages,
    });

    if (final.stop_reason !== "end_turn") {
      throw new Error(`Model stopped with "${final.stop_reason}"`);
    }
    return final.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("\n")
      .trim();
  };
}
