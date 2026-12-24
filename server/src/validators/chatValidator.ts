import { z } from 'zod';
import { cleanText, maxChatLength } from '../models/Chat.ts';

export const chatInput = z.strictObject({
  text: z.string().transform(cleanText).pipe(z.string()
    .regex(/[^\s\p{Cf}]/u, 'Enter a message.')
    .max(maxChatLength, 'Messages can contain up to 500 characters.')),
});

export const chatQuery = z.strictObject({
  limit: z.string().regex(/^[1-9]\d?$/).transform(Number).pipe(z.int().max(50)).default(25),
  before: z.string().regex(/^\d{1,13}:[a-f0-9]{24}$/, 'Invalid chat cursor.').optional(),
});
