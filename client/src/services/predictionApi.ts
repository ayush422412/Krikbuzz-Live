import { baseApi } from './baseApi';

export const buckets = ['0-5', '6-10', '11+'] as const;
export type Bucket = typeof buckets[number];
export interface Position { id: string; innings: number; over: number }
interface PickResult {
  bucket: Bucket;
  status: 'pending' | 'scored';
  points: number;
}
interface Standings {
  leaderboard: {
    rank: number;
    userId: string;
    name: string;
    points: number;
    exactPredictions: number;
    predictionsScored: number;
  }[];
  pagination: { page: number; totalPages: number; total: number; limit: number };
}

const tag = ({ id, innings, over }: Position) => ({
  type: 'Pick' as const, id: [id, innings, over].join(':'),
});

export const predictionApi = baseApi.enhanceEndpoints({ addTagTypes: ['Pick', 'Rankings'] }).injectEndpoints({
  endpoints: build => ({
    ownPrediction: build.query<{ prediction: PickResult | null }, Position>({
      query: ({ id, ...params }) => ({ url: 'matches/' + encodeURIComponent(id) + '/predictions/me', params }),
      providesTags: (_, __, position) => [tag(position)],
    }),
    predict: build.mutation<{ prediction: PickResult }, Position & { bucket: Bucket }>({
      query: ({ id, innings, over, bucket }) => ({
        url: 'matches/' + encodeURIComponent(id) + '/predictions', method: 'POST', body: { innings, over, bucket },
      }),
      invalidatesTags: (_, __, position) => [tag(position)],
    }),
    rankings: build.query<Standings, { id?: string; page: number }>({
      query: ({ id, page }) => ({ url: id ? 'matches/' + encodeURIComponent(id) + '/leaderboard' : 'leaderboard', params: { page } }),
      providesTags: (_, __, { id }) => [{ type: 'Rankings', id }],
    }),
  }),
});
