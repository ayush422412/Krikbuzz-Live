import { Types, type PipelineStage } from 'mongoose';
import Match, { type MatchData } from '../models/Match.ts';
import Delivery, { type DeliveryData } from '../models/Delivery.ts';
import Innings, { type InningsData } from '../models/Innings.ts';
import type { MatchInput, MatchList } from '../validators/matchValidator.ts';

type MatchWithInnings = MatchData & { _id: Types.ObjectId; innings: InningsData[] };

// Join only the selected page, using the matchId/inningsNumber index.
const lookup: PipelineStage.Lookup = {
  $lookup: {
    from: Innings.collection.name,
    localField: '_id',
    foreignField: 'matchId',
    pipeline: [{ $sort: { inningsNumber: 1 } }, { $unset: ['__v', 'scoringState'] }],
    as: 'innings',
  },
};

export function createMatch(input: MatchInput) {
  return Match.create({ ...input, status: 'UPCOMING', currentInnings: 1 });
}

export function demoMatches() {
  return Match.aggregate<MatchWithInnings>([
    { $match: { $or: [
      { publicId: 'demo', status: 'LIVE' },
      { publicId: /^demo-[0-9]{10}$/, status: 'COMPLETED' },
    ] } },
    { $sort: { status: -1, publicId: -1 } }, { $limit: 3 }, lookup,
    { $unset: ['__v', 'lastDeliverySeq'] },
  ]).readConcern('snapshot');
}

export function ensureDemo(input: MatchInput, publicId = 'demo') {
  const now = new Date();
  return Match.findOneAndUpdate(
    { publicId },
    { $setOnInsert: { ...input, createdAt: now, updatedAt: now } },
    { upsert: true, returnDocument: 'after', runValidators: true, timestamps: false },
  ).lean();
}

export function matchFilter(id: string) {
  return Types.ObjectId.isValid(id) ? { _id: new Types.ObjectId(id) } : { publicId: id };
}

export function resolveMatchId(id: string) {
  return Match.exists(matchFilter(id));
}

export function matchVersion(id: string) {
  return Match.findOne(matchFilter(id)).select('status currentInnings updatedAt +lastDeliverySeq').lean();
}

type Snapshot = MatchData & {
  _id: Types.ObjectId;
  innings?: InningsData & { _id: Types.ObjectId };
  recentDeliveries: DeliveryData[];
};

export async function scoreboardSnapshot(_id: Types.ObjectId, deliveryLimit = 6) {
  const [snapshot] = await Match.aggregate<Snapshot>([
    { $match: { _id } },
    { $lookup: {
      from: Innings.collection.name, localField: '_id', foreignField: 'matchId',
      let: { number: '$currentInnings' },
      pipeline: [{ $match: { $expr: { $eq: ['$inningsNumber', '$$number'] } } }],
      as: 'innings',
    } },
    { $set: { innings: { $first: '$innings' } } },
    { $lookup: {
      from: Delivery.collection.name, localField: '_id', foreignField: 'matchId',
      let: { current: '$innings._id' },
      pipeline: [
        { $match: { $expr: { $eq: ['$inningsId', '$$current'] } } },
        { $sort: { seq: -1 } }, { $limit: deliveryLimit },
        { $unset: ['eventId', 'eventHash', '__v'] },
      ],
      as: 'recentDeliveries',
    } },
    { $unset: ['__v', 'innings.__v'] },
  ]).readConcern('snapshot');
  return snapshot;
}

export async function findMatch(id: string) {
  const [match] = await Match.aggregate<MatchWithInnings>([
    { $match: matchFilter(id) }, { $limit: 1 }, lookup, { $unset: ['__v', 'lastDeliverySeq'] },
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
      { $unset: ['__v', 'lastDeliverySeq'] },
    ]),
    Match.countDocuments(filter),
  ]);
  return { matches, total };
}

export function findEditable(id: string) {
  return Match.findOne(matchFilter(id)).lean();
}

export function saveEdit(match: Pick<MatchWithInnings, '_id' | 'status' | 'updatedAt'>, input: MatchInput) {
  const { _id, status, updatedAt } = match;
  return Match.findOneAndUpdate({ _id, status, updatedAt },
    { $set: input }, { returnDocument: 'after', runValidators: true }).select('-__v');
}

export async function overview() {
  const counts = await Match.aggregate<{ _id: MatchData['status']; count: number }>([
    { $match: { publicId: { $not: /^demo(?:-\d{10})?$/i } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  return { LIVE: 0, UPCOMING: 0, COMPLETED: 0, ...Object.fromEntries(counts.map(c => [c._id, c.count])) };
}
