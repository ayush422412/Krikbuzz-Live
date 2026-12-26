import type { Match } from './matchApi';

export function isDemoMatch(match: Pick<Match, 'publicId'>) {
  return /^demo(?:-\d{10})?$/i.test(match.publicId ?? '');
}
