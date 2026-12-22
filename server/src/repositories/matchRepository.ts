import { Types, type PipelineStage } from 'mongoose';
import Match, { type MatchData } from '../models/Match.ts';
import Innings, { type InningsData } from '../models/Innings.ts';
import type { MatchInput, MatchList } from '../validators/matchValidator.ts';

type MatchWithInnings = MatchData & { _id: Types.ObjectId; innings: InningsData[] };

// Join only the selected page, using the matchId/inningsNumber index.
const lookup: PipelineStage.Lookup = {
  $lookup: {
    from: Innings.collection.name,
    localField: '_id',
    foreignField: 'matchId',
    pipeline: [{ $sort: { inningsNumber: 1 } }, { $unset: '__v' }],
    as: 'innings',
  },
};

export function createMatch(input: MatchInput) {
  return Match.create({ ...input, status: 'UPCOMING', currentInnings: 1 });
}

export function ensureDemo(input: MatchInput) {
  return Match.findOneAndUpdate(
    { publicId: 'demo' },
    { $setOnInsert: input },
    { upsert: true, returnDocument: 'after', runValidators: true },
  ).lean();
}

export async function findMatch(id: string) {
  const filter = Types.ObjectId.isValid(id) ? { _id: new Types.ObjectId(id) } : { publicId: id };
  const [match] = await Match.aggregate<MatchWithInnings>([
    { $match: filter }, { $limit: 1 }, lookup, { $unset: '__v' },
  ]);
  return match ?? null;
}

export async function listMatches({ status, page, limit }: MatchList) {
  const filter = status ? { status } : {};
  const [matches, total] = await Promise.all([
    Match.aggregate<MatchWithInnings>([
      { $match: filter },
      { $sort: { startTime: 1, _id: 1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      lookup,
      { $unset: '__v' },
    ]),
    Match.countDocuments(filter),
  ]);
  return { matches, total };
}
