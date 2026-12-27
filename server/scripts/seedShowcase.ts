import { createHash, randomBytes, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/database.ts';
import User from '../src/models/User.ts';
import Match from '../src/models/Match.ts';
import Innings from '../src/models/Innings.ts';
import Delivery from '../src/models/Delivery.ts';
import Chat from '../src/models/Chat.ts';
import Prediction from '../src/models/Prediction.ts';
import OverResult from '../src/models/OverResult.ts';
import Commentary from '../src/models/Commentary.ts';
import InningsSummary from '../src/models/InningsSummary.ts';
import WicketAlert from '../src/models/WicketAlert.ts';
import { hashPassword } from '../src/services/authService.ts';
import { deliveryTransaction } from '../src/services/deliveryTransaction.ts';
import { persistDelivery } from '../src/services/deliveryService.ts';
import { submitPrediction } from '../src/services/predictionService.ts';
import { pointsFor, runBucket } from '../src/services/predictionScoring.ts';
import { scorecardRecap } from '../src/services/inningsSummary.ts';
import * as predictions from '../src/repositories/predictionRepository.ts';
import { currentInnings, advanceInnings } from '../src/simulator/matchState.ts';
import { generateDelivery, lineup } from '../src/simulator/generator.ts';

// These are fictional exhibition fixtures, never the live Demo alias.
const squads = {
  PAK: ['Babar Azam', 'Mohammad Rizwan', 'Saim Ayub', 'Fakhar Zaman', 'Salman Agha', 'Shadab Khan', 'Iftikhar Ahmed', 'Shaheen Afridi', 'Naseem Shah', 'Haris Rauf', 'Abrar Ahmed'],
  NZ: ['Devon Conway', 'Finn Allen', 'Kane Williamson', 'Daryl Mitchell', 'Glenn Phillips', 'Mark Chapman', 'Mitchell Santner', 'Trent Boult', 'Tim Southee', 'Lockie Ferguson', 'Ish Sodhi'],
  IND: ['Rohit Sharma', 'Shubman Gill', 'Virat Kohli', 'Suryakumar Yadav', 'Rishabh Pant', 'Hardik Pandya', 'Ravindra Jadeja', 'Jasprit Bumrah', 'Kuldeep Yadav', 'Mohammed Siraj', 'Arshdeep Singh'],
  ENG: ['Phil Salt', 'Jos Buttler', 'Will Jacks', 'Jonny Bairstow', 'Harry Brook', 'Liam Livingstone', 'Moeen Ali', 'Jofra Archer', 'Adil Rashid', 'Mark Wood', 'Sam Curran'],
  AUS: ['Travis Head', 'David Warner', 'Mitchell Marsh', 'Glenn Maxwell', 'Marcus Stoinis', 'Tim David', 'Matthew Wade', 'Pat Cummins', 'Mitchell Starc', 'Adam Zampa', 'Josh Hazlewood'],
  SA: ['Reeza Hendricks', 'Quinton de Kock', 'Aiden Markram', 'Tristan Stubbs', 'Heinrich Klaasen', 'David Miller', 'Marco Jansen', 'Keshav Maharaj', 'Kagiso Rabada', 'Anrich Nortje', 'Tabraiz Shamsi'],
};
type Code = keyof typeof squads;
const names: Record<Code, string> = { PAK: 'Pakistan', NZ: 'New Zealand', IND: 'India', ENG: 'England', AUS: 'Australia', SA: 'South Africa' };
function team(code: Code) {
  return { name: names[code], code, players: squads[code].map((name, i) => ({
    name, role: i >= 7 ? 'bowler' : i === 1 ? 'wicketkeeper' : i === 6 ? 'all-rounder' : 'batter',
    captain: i === 0, wicketkeeper: i === 1,
  })) };
}
const fixtures: { key: string; a: Code; b: Code; completed: boolean; venue: string }[] = [
  { key: 'pak-nz', a: 'PAK', b: 'NZ', completed: false, venue: 'Lahore' },
  { key: 'ind-eng', a: 'IND', b: 'ENG', completed: false, venue: 'Mumbai' },
  { key: 'aus-sa-t20', a: 'AUS', b: 'SA', completed: true, venue: 'Melbourne' },
  { key: 'eng-aus-t20', a: 'ENG', b: 'AUS', completed: true, venue: 'London' },
];
const fanNames = ['Aarav', 'Meera', 'Kabir', 'Sara'];
const messages = [
  'Looking forward to this matchup!',
  'The opening partnership could set the tone.',
  'Interested to see how the bowlers handle the powerplay.',
  'I will be following the scorecard closely.',
];
const resultMessages = [
  'That was an interesting exhibition.',
  'The opening overs were worth watching.',
  'Checking the batting figures now.',
  'The scorecard tells the story of the chase.',
];
function stableId(value: string) {
  return new mongoose.Types.ObjectId(createHash('sha256').update('krikbuzz-showcase-v1:' + value).digest('hex').slice(0, 24));
}

// Two full-length fictional innings. Use the scoring engine for ends and wickets.
function showcaseBall(match: InstanceType<typeof Match>, innings: InstanceType<typeof Innings>, seq: number) {
  const xi = lineup(match);
  const base = generateDelivery({ ...innings.toObject(), matchId: match.id, inningsId: innings.id,
    sequence: seq, freeHit: false }, xi);
  const position = innings.legalBalls;
  const wicket = [20, 39, 59, 82, 101, 114].includes(position);
  if (wicket) {
    const state = innings.scoringState;
    const used = new Set([...(state?.dismissedBatters ?? []), base.striker, base.nonStriker]);
    const newBatter = xi[innings.battingTeam].find(name => !used.has(name));
    if (!newBatter) throw new Error('Missing replacement batter.');
    return { matchId: match.id, inningsId: innings.id, striker: base.striker, nonStriker: base.nonStriker,
      bowler: base.bowler, batRuns: 0, wicket: true, dismissalType: 'CAUGHT' as const,
      dismissedPlayer: base.striker, newBatter };
  }
  const patterns = innings.inningsNumber === 1
    ? [[0, 1, 2, 4, 1, 1], [1, 0, 1, 4, 2, 1], [0, 1, 1, 6, 1, 0]]
    : [[0, 1, 1, 4, 0, 1], [1, 0, 2, 4, 1, 0], [0, 1, 1, 4, 1, 0]];
  let batRuns = patterns[Math.floor(position / 6) % patterns.length][position % 6];
  if (innings.scoringState?.target) batRuns = Math.min(batRuns, innings.scoringState.target - innings.totalRuns - 1);
  return { matchId: match.id, inningsId: innings.id, striker: base.striker, nonStriker: base.nonStriker,
    bowler: base.bowler, batRuns };
}

async function removeShortShowcases() {
  const expected = [
    { publicId: 'showcase-aus-sa', title: 'Australia vs South Africa · Sample 3-over exhibition', a: 'AUS', b: 'SA' },
    { publicId: 'showcase-eng-aus', title: 'England vs Australia · Sample 3-over exhibition', a: 'ENG', b: 'AUS' },
  ];
  await mongoose.connection.transaction(async session => {
    for (const item of expected) {
      const replacement = await Match.findOne({ publicId: item.publicId + '-t20', status: 'COMPLETED' }).session(session);
      if (!replacement) throw new Error('Full T20 replacement is not complete.');
      const innings = await Innings.find({ matchId: replacement._id, status: 'COMPLETED' }).session(session);
      if (innings.length !== 2 || innings.some(row => row.legalBalls !== 120)) throw new Error('Replacement is not 20 overs per innings.');
      const old = await Match.findOne({ publicId: item.publicId }).session(session);
      if (!old) continue;
      if (old.title !== item.title || old.status !== 'COMPLETED' || old.teamA.code !== item.a || old.teamB.code !== item.b) {
        throw new Error('Refusing to remove an unexpected match.');
      }
      for (const model of [Delivery, Innings, Chat, Prediction, OverResult, Commentary, InningsSummary, WicketAlert]) {
        await mongoose.connection.collection(model.collection.name).deleteMany({ matchId: old._id }, { session });
      }
      await Match.deleteOne({ _id: old._id }, { session });
    }
  });
  console.log('Short sample matches removed after verifying both full T20 replacements.');
}
async function main() {
  if (!process.argv.includes('--apply')) {
    console.log('Preview only. Use --apply to add two scheduled and two completed sample fixtures to MONGODB_URI.');
    return;
  }
  await connectDatabase();
  const locks = mongoose.connection.db!.collection<{ _id: string; owner: string; until: Date }>('showcase_seed_locks');
  const owner = randomUUID();
  let locked = false;
  try {
    try {
      await locks.updateOne({ _id: 'v1', until: { $lte: new Date() } },
        { $set: { owner, until: new Date(Date.now() + 3600000) } }, { upsert: true });
      locked = true;
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        throw new Error('Another showcase seed is running.');
      }
      throw error;
    }
    const fans = [];
    for (const name of fanNames) {
      const email = 'showcase-' + name.toLowerCase() + '@example.invalid';
      const display = name + ' (Sample)';
      const existing = await User.findOne({ email });
      if (existing && (existing.role !== 'fan' || existing.name !== display)) throw new Error('Sample account ID collision.');
      fans.push(existing ?? await User.create({ email, name: display, role: 'fan', password: await hashPassword(randomBytes(32).toString('hex')) }));
    }
    for (const [index, fixture] of fixtures.entries()) {
      const publicId = 'showcase-' + fixture.key;
      const title = `${names[fixture.a]} vs ${names[fixture.b]} · Sample ${fixture.completed ? 'T20' : 'fixture'}`;
      let match = await Match.findOne({ publicId });
      if (match && (match.title !== title || match.teamA.code !== fixture.a || match.teamB.code !== fixture.b)) {
        throw new Error('Sample match ID collision.');
      }
      match ??= await Match.create({ publicId, title, format: 'T20', teamA: team(fixture.a), teamB: team(fixture.b),
        venue: fixture.venue, status: 'UPCOMING', currentInnings: 1,
        startTime: new Date(Date.now() + (fixture.completed ? -1 : 1) * (index + 2) * 86400000) });
      for (const [fanIndex, fan] of fans.entries()) {
        await Chat.updateOne({ _id: stableId(publicId + ':chat:' + fanIndex) }, { $setOnInsert: {
          matchId: match._id, userId: fan._id, text: (fixture.completed ? resultMessages : messages)[fanIndex],
        } }, { upsert: true });
      }
      if (!fixture.completed) {
        for (const [fanIndex, fan] of fans.entries()) {
          if (!await Prediction.exists({ matchId: match._id, userId: fan._id, innings: 1, over: 1 })) {
            await submitPrediction(publicId, fan.id, { innings: 1, over: 1, bucket: ['0-5', '6-10', '11+', '6-10'][fanIndex] });
          }
        }
        console.log('Scheduled sample ready:', publicId);
        continue;
      }
      // Resume interrupted work from the stored innings and delivery sequence.
      for (let tick = 0; tick < 250 && match.status !== 'COMPLETED'; tick++) {
        const innings = await mongoose.connection.transaction(session => currentInnings(match!, session));
        const over = Math.floor(innings.legalBalls / 6) + 1;
        if (innings.legalBalls % 6 === 0) {
          for (const [fanIndex, fan] of fans.entries()) {
            if (!await Prediction.exists({ matchId: match._id, userId: fan._id, innings: match.currentInnings, over })) {
              await submitPrediction(publicId, fan.id, { innings: match.currentInnings, over, bucket: ['0-5', '6-10', '11+', '6-10'][fanIndex] });
            }
          }
        }
        await deliveryTransaction(match.id, async tx => {
          const fresh = await Match.findById(match!._id).session(tx.session).orFail();
          const active = await currentInnings(fresh, tx.session);
          if (!active.scoringState?.maxOvers) {
          active.set('scoringState.maxOvers', 20);
            await active.save({ session: tx.session });
          }
          const last = await Delivery.findOne({ matchId: fresh._id }).sort({ seq: -1 }).select('seq').session(tx.session);
          const seq = (last?.seq ?? 0) + 1;
          const ball = showcaseBall(fresh, active, seq);
          await persistDelivery(ball, 'showcase:' + seq, tx);
          // Save factual sample commentary in the same transaction so the AI worker
          // never needs to call a paid provider for these exhibition balls.
          const text = ball.wicket ? `Wicket by ${ball.bowler}.` : ball.batRuns
            ? `${ball.batRuns} run${ball.batRuns === 1 ? '' : 's'} by ${ball.striker}.`
            : `Dot ball by ${ball.bowler}.`;
          await Commentary.updateOne({ matchId: fresh._id, deliverySeq: seq, status: 'pending' },
            { $set: { text, status: 'completed' }, $unset: { nextCheck: 1 } }, { session: tx.session });
          const ended = await Innings.exists({ _id: active._id, status: 'COMPLETED' }).session(tx.session);
          if (ended) {
            await InningsSummary.updateOne({ matchId: fresh._id, innings: active.inningsNumber, status: 'pending' },
              { $set: { nextCheck: new Date(Date.now() + 3600000) } }, { session: tx.session });
            await advanceInnings(fresh, active.battingTeam, tx.session);
          }
        });
        match = await Match.findById(match._id).orFail();
      }
      if (match.status !== 'COMPLETED') throw new Error('Sample match did not finish within the tick limit.');
      for (const result of await OverResult.find({ matchId: match._id, scored: false })) {
        const total = await predictions.overTotal(result.inningsId, result.over);
        const bucket = runBucket(total);
        for (const pick of ['0-5', '6-10', '11+'] as const) await predictions.award(result, pick, pointsFor(pick, bucket));
        await predictions.finishResult(result._id, total, bucket);
      }
      for (const innings of await Innings.find({ matchId: match._id, status: 'COMPLETED' })) {
        const recap = await scorecardRecap(match._id, innings.inningsNumber);
        if (recap) await InningsSummary.updateOne({ matchId: match._id, innings: innings.inningsNumber, status: 'pending' },
          { $set: { ...recap, status: 'completed' }, $unset: { nextCheck: 1 } }, { runValidators: true });
      }
      for (const ball of await Delivery.find({ matchId: match._id }).select('seq runs batsman bowler wicket totalRuns').lean()) {
        const text = ball.wicket ? `Wicket by ${ball.bowler}.` : ball.runs
          ? `${ball.runs} run${ball.runs === 1 ? '' : 's'} by ${ball.batsman}.`
          : ball.totalRuns ? `Extra run by ${ball.bowler}.` : `Dot ball by ${ball.bowler}.`;
        await Commentary.updateOne({ matchId: match._id, deliverySeq: ball.seq, status: 'pending' },
          { $set: { text, status: 'completed' }, $unset: { nextCheck: 1 } });
      }
      console.log('Completed sample ready:', publicId);
    }
    if (process.argv.includes('--replace-short')) await removeShortShowcases();
  } finally {
    if (locked) await locks.deleteOne({ _id: 'v1', owner });
    await mongoose.disconnect();
  }
}
main().catch(error => { console.error('Showcase seed failed:', error instanceof Error ? error.name : 'Unknown'); process.exitCode = 1; });
