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

interface MatchPage {
  matches: Match[];
  pagination: { page: number; total: number; totalPages: number; limit: number };
}

export const matchApi = baseApi.enhanceEndpoints({ addTagTypes: ['Matches'] }).injectEndpoints({
  endpoints: build => ({
    matches: build.query<MatchPage, { page: number; limit: number; status?: MatchStatus }>({
      query: params => ({ url: 'matches', params }),
      providesTags: ['Matches'],
      keepUnusedDataFor: 30,
    }),
    match: build.query<Match, string>({
      query: id => 'matches/' + encodeURIComponent(id),
      providesTags: ['Matches'],
    }),
  }),
});

export const { useMatchesQuery, useMatchQuery } = matchApi;
