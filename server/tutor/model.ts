// The model behind the tutor, as an interface, so the route never knows
// which AI service answers (the same idea as Db in server/db/types.ts).
//
//   production: Cloudflare Workers AI through the `AI` binding (free plan:
//               10,000 neurons a day for the whole account).
//   tests:      a fake that records the prompt and returns canned text.

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface TutorModel {
  /** One answer to the conversation. Throws when the service fails or the daily allowance is spent. */
  answer(messages: ChatMessage[]): Promise<string>;
}

/** The slice of the Workers AI binding we use. */
export interface AiBinding {
  run(model: string, input: { messages: ChatMessage[]; max_tokens?: number; temperature?: number }): Promise<unknown>;
}

/**
 * Chosen from the models the free plan still allows (2026-07 changelog moved
 * the largest ones to the paid plan). Gemma 4 26B-A4B is a mixture of experts
 * with 4B active parameters: 9,091 neurons per million input tokens and
 * 27,273 per million output tokens, and it does not spend tokens on hidden
 * "thinking", so an answer's cost is predictable. About 22 neurons for a
 * 1,500-token prompt and a 300-token answer.
 */
export const TUTOR_MODEL_ID = '@cf/google/gemma-4-26b-a4b-it';

/** Output cap: about 300 words. Also caps the cost of one answer. */
export const MAX_ANSWER_TOKENS = 400;

/** Workers AI answers in one of two shapes depending on the model: `{ response }` or OpenAI-style `{ choices }`. */
export function answerText(out: unknown): string {
  if (out && typeof out === 'object') {
    const o = out as { response?: unknown; choices?: { message?: { content?: unknown } }[] };
    if (typeof o.response === 'string') return o.response;
    const c = o.choices?.[0]?.message?.content;
    if (typeof c === 'string') return c;
  }
  throw new Error('The AI service returned an answer in an unknown shape.');
}

export function workersAiModel(ai: AiBinding): TutorModel {
  return {
    async answer(messages) {
      const out = await ai.run(TUTOR_MODEL_ID, { messages, max_tokens: MAX_ANSWER_TOKENS, temperature: 0.3 });
      return answerText(out);
    },
  };
}
