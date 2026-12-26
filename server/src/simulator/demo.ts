import type { ClientSession } from 'mongoose';
import Match from '../models/Match.ts';
import Innings from '../models/Innings.ts';
import Delivery from '../models/Delivery.ts';
import Chat from '../models/Chat.ts';
import Prediction from '../models/Prediction.ts';
import OverResult from '../models/OverResult.ts';
import Commentary from '../models/Commentary.ts';
import InningsSummary from '../models/InningsSummary.ts';
import WicketAlert from '../models/WicketAlert.ts';
import PushSubscription from '../models/PushSubscription.ts';
import { transaction } from '../repositories/deliveryRepository.ts';
import { archiveRankings } from '../repositories/predictionRepository.ts';
import { currentInnings } from './matchState.ts';

const numbered = /^demo-[0-9]{10}$/;
const indiaSquad = [
  { name: 'Rohit Sharma', role: 'batter', captain: true },
  { name: 'Yashasvi Jaiswal', role: 'batter' },
  { name: 'Virat Kohli', role: 'batter' },
  { name: 'Suryakumar Yadav', role: 'batter' },
  { name: 'Rishabh Pant', role: 'wicketkeeper', wicketkeeper: true },
  { name: 'Hardik Pandya', role: 'all-rounder' },
  { name: 'Ravindra Jadeja', role: 'all-rounder' },
  { name: 'Jasprit Bumrah', role: 'bowler' },
  { name: 'Kuldeep Yadav', role: 'bowler' },
  { name: 'Mohammed Siraj', role: 'bowler' },
  { name: 'Arshdeep Singh', role: 'bowler' },
] as const;
const australiaSquad = [
  { name: 'Travis Head', role: 'batter' },
  { name: 'Usman Khawaja', role: 'batter' },
  { name: 'Steve Smith', role: 'batter', captain: true },
  { name: 'Marnus Labuschagne', role: 'batter' },
  { name: 'Josh Inglis', role: 'wicketkeeper', wicketkeeper: true },
  { name: 'Mitchell Marsh', role: 'all-rounder' },
  { name: 'Cameron Green', role: 'all-rounder' },
  { name: 'Pat Cummins', role: 'bowler' },
  { name: 'Mitchell Starc', role: 'bowler' },
  { name: 'Josh Hazlewood', role: 'bowler' },
  { name: 'Adam Zampa', role: 'bowler' },
] as const;
const demoTitle = 'India vs Australia';
const demoVenue = 'Melbourne Cricket Ground';

// Move the reserved alias in the same transaction as the final delivery.
// Foreign keys and socket rooms always refer to the immutable MongoDB ID.
export async function liveDemo(session: ClientSession) {
  const current = await Match.findOne({ publicId: 'demo' }).session(session);
  if (current && current.status !== 'COMPLETED') {
    if (current.status === 'UPCOMING') {
      current.status = 'LIVE';
      await current.save({ session });
      await currentInnings(current, session);
    }
    return current._id;
  }

  const latest = await Match.findOne({ publicId: numbered }).sort({ publicId: -1 }).session(session);
  let round = latest ? Number(latest.publicId.slice(5)) : 0;
  if (current) {
    // Older installations left the alias on round one.
    const previous = latest && current.createdAt < latest.createdAt ? 1 : ++round;
    await Match.collection.updateOne({ _id: current._id, publicId: 'demo' },
      { $set: { publicId: 'demo-' + String(previous).padStart(10, '0') } }, { session });
  }
  if (latest && latest.status !== 'COMPLETED') {
    await Match.collection.updateOne({ _id: latest._id },
      { $set: { publicId: 'demo', status: 'LIVE' } }, { session });
    await currentInnings(latest, session);
    return latest._id;
  }

  const demo = new Match({
    publicId: 'demo', status: 'LIVE', title: round ? demoTitle + ' · Match ' + (round + 1) : demoTitle,
    teamA: { name: 'India', code: 'IND', players: indiaSquad },
    teamB: { name: 'Australia', code: 'AUS', players: australiaSquad },
    format: 'T20', venue: demoVenue, startTime: new Date(),
  });
  await demo.save({ session });
  await currentInnings(demo, session);
  return demo._id;
}

export async function pruneDemoHistory() {
  const archived = { publicId: numbered, status: 'COMPLETED' } as const;
  const expired = await Match.find(archived).sort({ publicId: -1 }).skip(2).select('_id').lean();
  for (const { _id } of expired) {
    await transaction(async session => {
      if (!(await Match.deleteOne({ ...archived, _id }, { session })).deletedCount) return;
      await archiveRankings(_id, session);
      for (const model of [Delivery, Innings, Chat, Prediction, OverResult, Commentary, InningsSummary, WicketAlert]) {
        await model.collection.deleteMany({ matchId: _id }, { session });
      }
      await PushSubscription.updateMany({ 'matches.matchId': _id },
        { $pull: { matches: { matchId: _id } } }, { session });
      await Match.db.collection('match_simulations').deleteOne({ _id }, { session });
    });
  }
}
