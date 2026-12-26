export interface Commentary {
  matchId: string;
  innings: number;
  deliverySeq: number;
  text: string;
  timestamp: string;
}

export interface SummaryReady {
  matchId: string;
  innings: number;
  status: 'completed';
}

export type Summary = (SummaryReady & { summary: string; highlights: [string, string, string] })
  | { matchId: string; innings: number; status: 'pending' | 'failed' | 'unavailable';
      recap?: { summary: string; highlights: [string, string, string] } };

export function addLines(id: string, lines: Record<number, Commentary>, incoming: Commentary[]) {
  for (const line of incoming) {
    if (line.matchId === id && line.deliverySeq > 0 && Number.isSafeInteger(line.deliverySeq)) {
      lines[line.deliverySeq] ??= line;
    }
  }
  return lines;
}

export function askError(error: unknown) {
  const status = error && typeof error === 'object' && 'status' in error ? error.status : null;
  if (status === 429) return 'Question limit reached. Try again in a minute.';
  if (status === 401) return 'Sign in again to ask a question.';
  if (status === 503) return 'AI is unavailable. Try one of the suggested scorecard questions above.';
  if (status === 400) return 'Enter a question of up to 400 characters.';
  return 'Couldn’t get an answer. Please try again later.';
}
