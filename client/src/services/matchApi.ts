import { baseApi } from './baseApi';
import { saveCard } from './scorecards';

export type MatchStatus = 'LIVE' | 'UPCOMING' | 'COMPLETED';
export type SimulatorAction = 'start' | 'pause' | 'resume' | 'stop';
export interface Player {
  name: string;
  role: 'batter' | 'bowler' | 'all-rounder' | 'wicketkeeper';
  captain: boolean;
  wicketkeeper: boolean;
  imageUrl?: string;
}
export interface Team {
  name: string;
  code: string;
  logoUrl?: string;
  players?: Player[];
}

export interface Match {
  _id: string;
  publicId?: string;
  title: string;
  format: 'T20' | 'ODI' | 'TEST';
  teamA: Team;
  teamB: Team;
  status: MatchStatus;
  venue: string;
  startTime: string;
  currentInnings: number;
  innings: {
    inningsNumber: number;
    battingTeam: 'teamA' | 'teamB';
    totalRuns: number;
    totalWickets: number;
    legalBalls: number;
    status: 'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED';
  }[];
}

export interface Extras {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penaltyRuns: number;
}

export interface Delivery {
  matchId: string;
  inningsId: string;
  seq: number;
  over: number;
  ballInOver: number;
  isLegalDelivery: boolean;
  batsman: string;
  nonStriker?: string;
  bowler: string;
  runs: number;
  totalRuns: number;
  wicket: boolean;
  dismissedPlayer?: string;
  dismissalType?: string;
  newBatter?: string;
  crossedOnRunOut?: boolean;
  extras: Extras;
}

export interface Scoreboard {
  match: Omit<Match, 'innings'>;
  innings: (Omit<Match['innings'][number], 'battingTeam'> & {
    _id: string;
    battingTeam: Team;
    bowlingTeam: Team;
    overs: string;
    ballsRemaining: number | null;
    currentRunRate: number;
    extras: Extras;
    striker: string | null;
    nonStriker: string | null;
    bowler: string | null;
  }) | null;
  recentDeliveries: Delivery[];
}

export type MatchInput = Pick<Match, 'title' | 'format' | 'teamA' | 'teamB' | 'venue' | 'startTime'>;

interface MatchPage {
  matches: Match[];
  pagination: { page: number; total: number; totalPages: number; limit: number };
}

export const matchApi = baseApi.enhanceEndpoints({ addTagTypes: ['Matches', 'Scoreboard'] }).injectEndpoints({
  endpoints: build => ({
    demoMatches: build.query<{ matches: Match[] }, void>({
      query: () => 'matches/demo/recent',
      providesTags: result => result?.matches.map(match => ({ type: 'Matches' as const, id: match._id })) ?? [],
      keepUnusedDataFor: 0,
    }),
    createMatch: build.mutation<Omit<Match, 'innings'>, MatchInput>({
      query: body => ({ url: 'matches', method: 'POST', body }),
      invalidatesTags: result => result ? ['Matches'] : [],
    }),
    overview: build.query<Record<MatchStatus, number>, void>({
      query: () => 'matches/admin/overview',
      providesTags: ['Matches'],
    }),
    upload: build.mutation<{ url: string }, File>({
      query: file => ({ url: 'images', method: 'POST', body: file, headers: { 'Content-Type': file.type } }),
    }),
    editMatch: build.mutation<Omit<Match, 'innings'>, { id: string; input: MatchInput }>({
      query: ({ id, input }) => ({ url: 'matches/' + id, method: 'PATCH', body: {
        ...input, teamA: { ...input.teamA, logoUrl: input.teamA.logoUrl ?? null },
        teamB: { ...input.teamB, logoUrl: input.teamB.logoUrl ?? null },
      } }),
      invalidatesTags: ['Matches', 'Scoreboard'],
    }),
    simulation: build.query<{ state: 'running' | 'paused' | 'stopped' | 'completed' | 'error' }, string>({
      query: id => 'matches/' + id + '/simulate',
      providesTags: ['Matches'],
    }),
    simulate: build.mutation<{ state: string }, { id: string; action: SimulatorAction }>({
      query: ({ id, action }) => ({ url: 'matches/' + id + '/simulate', method: 'POST', body: { action } }),
      invalidatesTags: ['Matches', 'Scoreboard'],
    }),
    balls: build.query<{ balls: Delivery[] }, string>({
      query: id => ({ url: 'matches/' + encodeURIComponent(id) + '/balls', params: { since: 0 } }),
      transformResponse: ({ balls }: { balls: Delivery[] }) => {
        const unique = new Map(balls.map(ball => [ball.seq, ball]));
        return { balls: [...unique.values()].sort((a, b) => a.seq - b.seq) };
      },
      // A manual refresh may have started before a live ball was committed.
      merge(current, response) {
        if (response.balls.length >= current.balls.length) return response;
      },
    }),
    matches: build.query<MatchPage, { page: number; limit: number; status?: MatchStatus }>({
      query: params => ({ url: 'matches', params }),
      providesTags: ['Matches'],
      keepUnusedDataFor: 30,
    }),
    scoreboard: build.query<Scoreboard, string>({
      query: id => 'matches/' + encodeURIComponent(id) + '/scoreboard',
      merge(current, incoming) {
        const last = (board: Scoreboard) => board.recentDeliveries.at(-1)?.seq ?? 0;
        if (current.match._id !== incoming.match._id || last(incoming) >= last(current)) return incoming;
      },
      async onQueryStarted(id, { queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          if (id === data.match.publicId || id === data.match._id) await saveCard(data);
        } catch {
          // A failed request or unavailable storage must leave live scoring usable.
        }
      },
      providesTags: (_data, _error, id) => [{ type: 'Scoreboard', id }],
    }),
  }),
});

export const { useMatchesQuery, useScoreboardQuery, useBallsQuery } = matchApi;
