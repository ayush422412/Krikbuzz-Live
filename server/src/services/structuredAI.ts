import { z } from 'zod';

export class CreditUnavailable extends Error {}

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
  provider?: 'openai' | 'gemini';
}

// Transport failures throw. A malformed completion cannot become a public
// error or answer. Each caller also checks its own domain constraints.
export async function structuredAI(request: Request): Promise<unknown> {
  if (request.provider === 'gemini') return gemini(request);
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
    if (response.status === 429) {
      const body = await response.json().catch(() => null);
      const result = z.object({ error: z.object({
        code: z.enum(['credit_balance_exhausted', 'insufficient_quota']),
      }) }).safeParse(body);
      if (result.success) throw new CreditUnavailable('AI credits unavailable');
    } else {
      await response.body?.cancel();
    }
    throw new Error('AI unavailable');
  }
  try {
    const parsed = envelope.parse(await response.json());
    return JSON.parse(parsed.choices[0].message.content);
  } catch {
    return null;
  }
}

const geminiEnvelope = z.object({
  candidates: z.array(z.object({
    content: z.object({ parts: z.array(z.object({ text: z.string() })) }),
    finishReason: z.string().optional(),
  })).min(1),
});

async function gemini(request: Request): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error('Gemini API unavailable');
  const model = request.model || 'gemini-3.8-flash';
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: request.instructions }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(request.input) }] }],
      generationConfig: {
        maxOutputTokens: request.tokens ?? 150,
        responseMimeType: 'application/json',
        responseJsonSchema: request.schema,
      },
    }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const details = z.object({ error: z.object({ status: z.string().optional(), message: z.string().optional() }) }).safeParse(body);
    if (response.status === 429 || (response.status === 403 && details.success &&
        /quota|resource.?exhausted|billing/i.test((details.data.error.status ?? '') + ' ' + (details.data.error.message ?? '')))) {
      throw new CreditUnavailable('Gemini quota unavailable');
    }
    const code = details.success ? details.data.error.status : undefined;
    throw new Error(`Gemini API request failed (HTTP ${response.status}${code ? ' ' + code : ''})`);
  }
  try {
    const parsed = geminiEnvelope.parse(await response.json());
    const content = parsed.candidates[0].content.parts.map(part => part.text).join('');
    return JSON.parse(content);
  } catch {
    return null;
  }
}
