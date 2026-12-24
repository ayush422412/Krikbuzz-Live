import { z } from 'zod';
import { logger } from '../utils/logger.ts';

const responseSchema = z.object({
  results: z.tuple([z.object({
    flagged: z.boolean(),
    categories: z.object({
      harassment: z.boolean(), 'harassment/threatening': z.boolean(),
      hate: z.boolean(), 'hate/threatening': z.boolean(),
      violence: z.boolean(), 'violence/graphic': z.boolean(),
      sexual: z.boolean(), 'sexual/minors': z.boolean(),
      illicit: z.boolean(), 'illicit/violent': z.boolean(),
      'self-harm': z.boolean(), 'self-harm/intent': z.boolean(), 'self-harm/instructions': z.boolean(),
    }).catchall(z.boolean()),
  })]),
});

type Decision =
  | { status: 'allowed' }
  | { status: 'blocked'; category: string }
  | { status: 'unavailable' };

export async function moderateChat(text: string): Promise<Decision> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) {
    logger.warn('Chat moderation credentials are missing');
    return { status: 'unavailable' };
  }
  try {
    const response = await fetch('https://api.openai.com/v1/moderations', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'omni-moderation-latest', input: text }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      logger.warn({ status: response.status }, 'Chat moderation request failed');
      return { status: 'unavailable' };
    }
    const { results: [result] } = responseSchema.parse(await response.json());
    const category = Object.keys(result.categories).find(name => result.categories[name]);
    return result.flagged || category
      ? { status: 'blocked', category: category ?? 'flagged' }
      : { status: 'allowed' };
  } catch {
    logger.warn('Chat moderation timed out or returned an invalid response');
    return { status: 'unavailable' };
  }
}
