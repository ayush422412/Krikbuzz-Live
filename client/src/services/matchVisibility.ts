// Demo fixtures have reserved public IDs, including archived demo rounds.
export function isDemoMatch(match: { _id: string; publicId?: string }) {
  return /^demo(?:-\d{10})?$/i.test(match.publicId ?? match._id);
}
