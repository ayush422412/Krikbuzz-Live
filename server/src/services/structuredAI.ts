import { z } from 'zod';

const envelope = z.object({ choices: z.tuple([z.object({
  finish_reason: z.literal('stop'), message: z.object({ content: z.string(), refusal: z.null().optional() }),
})]) });

interface Request {
  name: string;
  instructions: string;
  input: object;
  schema: object;
  model?: string;
  tokens?: number;
}

// Transport failures throw. A malformed completion cannot become a public
// error or answer. Each caller also checks its own domain constraints.
export async function structuredAI(request: Request): Promise<unknown> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('AI unavailable');
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: request.model || 'gpt-4.1-mini', store: false, max_completion_tokens: request.tokens ?? 150,
      messages: [
        { role: 'system', content: request.instructions },
        { role: 'user', content: JSON.stringify(request.input) },
      ],
      response_format: { type: 'json_schema', json_schema: {
        name: request.name, strict: true, schema: request.schema,
      } },
    }),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('AI unavailable');
  }
  try {
    const parsed = envelope.parse(await response.json());
    return JSON.parse(parsed.choices[0].message.content);
  } catch {
    return null;
  }
}
