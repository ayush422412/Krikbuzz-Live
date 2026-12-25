import { baseApi } from './baseApi';
import type { Match } from './matchApi';
import { addLines, type Commentary, type Summary } from './matchAI';

export const aiApi = baseApi.enhanceEndpoints({ addTagTypes: ['MatchAI', 'Summary'] }).injectEndpoints({
  endpoints: build => ({
    ask: build.mutation<{ answer: string }, { id: string; question: string }>({
      query: ({ id, question }) => ({ url: 'matches/' + id + '/ask', method: 'POST', body: { question } }),
    }),
    inningsList: build.query<Match['innings'], { id: string; stage: string }>({
      query: ({ id }) => 'matches/' + id,
      transformResponse: (match: Match) => match.innings.filter(row => row.status === 'COMPLETED'),
    }),
    summary: build.query<Summary, { id: string; innings: number }>({
      query: ({ id, innings }) => 'matches/' + id + '/innings/' + innings + '/summary',
      providesTags: (row, _, { id, innings }) => row?.status === 'completed' ? [] : [
        { type: 'MatchAI', id }, { type: 'Summary', id: id + ':' + innings },
      ],
    }),
    commentary: build.query<Record<number, Commentary>, string>({
      async queryFn(id, _api, _options, fetch) {
        const lines: Record<number, Commentary> = {};
        // Jobs can finish out of sequence. Re-read earlier gaps on reconnect.
        let since = 0;
        while (true) {
          const result = await fetch({ url: 'matches/' + id + '/commentary', params: { since, limit: 100 } });
          if (result.error) return { error: result.error };
          const page = result.data as { commentary: Commentary[]; nextSince: number | null };
          addLines(id, lines, page.commentary);
          if (page.nextSince === null) return { data: lines };
          if (page.nextSince <= since) return { error: { status: 'CUSTOM_ERROR', error: 'Invalid commentary cursor' } };
          since = page.nextSince;
        }
      },
      providesTags: (_, _error, id) => [{ type: 'MatchAI', id }],
      merge(current, incoming) { Object.assign(current, incoming); },
    }),
  }),
});
