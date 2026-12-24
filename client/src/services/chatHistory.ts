export interface ChatMessage {
  id: string;
  matchId: string;
  createdAt: string;
  text: string;
  sender: { name: string };
}

export interface ChatPage {
  messages: ChatMessage[];
  nextCursor: string | null;
}

export function mergeMessages(matchId: string, current: ChatMessage[], incoming: ChatMessage[]) {
  const messages = new Map(current.filter(message => message.matchId === matchId).map(message => [message.id, message]));
  for (const message of incoming) {
    if (message.matchId === matchId) messages.set(message.id, message);
  }
  return [...messages.values()].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

// Resume from the last successful history read. A live event may have already
// reached us, so its presence alone cannot mark the end of a gap.
export async function recoverHistory(
  load: (before?: string) => Promise<ChatPage>,
  previous: string | null | undefined,
) {
  const page = await load();
  const messages = [...page.messages];
  let batch = page;
  while (previous !== undefined && batch.nextCursor && !batch.messages.some(item => item.id === previous)) {
    batch = await load(batch.nextCursor);
    messages.push(...batch.messages);
  }
  return { messages, newest: page.messages.at(-1)?.id ?? null, nextCursor: page.nextCursor };
}

export function chatError(status: unknown) {
  switch (status) {
    case 422: return 'Please rephrase your message to keep chat respectful.';
    case 429: return 'You can send five messages every ten seconds. Please wait and try again.';
    case 503: return 'Chat is temporarily unavailable. Please try again later.';
    case 401: return 'Sign in again to send messages.';
    case 403: return 'Only fans can send messages.';
    case 400: return 'Enter a message of up to 500 characters.';
    default: return 'Could not confirm delivery. Check chat before retrying.';
  }
}
