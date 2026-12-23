import { baseApi } from './baseApi';

export type MatchStatus = 'LIVE' | 'UPCOMING' | 'COMPLETED';
export interface Team {
  name: string;
  code: string;
  logoUrl?: string;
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
  batsman: string;
  bowler: string;
  runs: number;
  totalRuns: number;
  wicket: boolean;
  dismissedPlayer?: string;
  dismissalType?: string;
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

type MatchInput = Pick<Match, 'title' | 'format' | 'teamA' | 'teamB' | 'venue' | 'startTime'>;

interface MatchPage {
  matches: Match[];
  pagination: { page: number; total: number; totalPages: number; limit: number };
}

export const matchApi = baseApi.enhanceEndpoints({ addTagTypes: ['Matches', 'Scoreboard'] }).injectEndpoints({
  endpoints: build => ({
    createMatch: build.mutation<Omit<Match, 'innings'>, MatchInput>({
      query: body => ({ url: 'matches', method: 'POST', body }),
      invalidatesTags: result => result ? ['Matches'] : [],
    }),
    simulate: build.mutation<{ matchId: string; state: 'scheduled' | 'already_scheduled' }, string>({
      query: id => ({ url: 'matches/' + encodeURIComponent(id) + '/simulate', method: 'POST' }),
      invalidatesTags: ['Matches'],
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
      providesTags: (_data, _error, id) => ['Matches', { type: 'Scoreboard', id }],
    }),
  }),
});

export const { useMatchesQuery, useScoreboardQuery, useBallsQuery } = matchApi;
