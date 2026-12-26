import { useEffect, useRef, useState } from 'react';
import { aiApi } from '../services/aiApi';
import { askError } from '../services/matchAI';
import VoiceControls from './VoiceControls';
import type { Scoreboard } from '../services/matchApi';

const control = 'min-h-11 rounded-xl border px-3 text-sm font-semibold focus-visible:outline-2 disabled:opacity-50';

function Recap({ id, innings, team }: { id: string; innings: number; team: string }) {
  const { currentData, isFetching, isError, error, refetch } = aiApi.useSummaryQuery(
    { id, innings }, { refetchOnMountOrArgChange: true },
  );
  const missing = error && 'status' in error && error.status === 404;
  const recap = currentData?.status === 'completed' ? currentData : currentData?.recap;
  useEffect(() => {
    if (currentData?.status !== 'pending' || recap || isError) return;
    const timer = window.setTimeout(refetch, 31000);
    return () => window.clearTimeout(timer);
  }, [currentData, recap, isError, refetch]);
  return (
    <article className="min-w-0 space-y-2 border-t border-slate-300 pt-4 wrap-anywhere">
      <h3 className="font-bold">Innings {innings} · {team} · {currentData?.status === 'completed' ? 'AI summary' : 'Scorecard recap'}</h3>
      {recap ? <>
        <p>{recap.summary}</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {recap.highlights.map(line => <li key={line}>{line}</li>)}
        </ul>
      </> : <>
        <p role="status">{isFetching ? 'Loading summary…' : missing ? 'No summary available for this innings.'
          : isError ? 'Couldn’t load the summary.' : currentData?.status === 'failed'
            ? 'Summary generation failed.' : 'Preparing the innings summary…'}</p>
        <button className={control} disabled={isFetching} onClick={() => refetch()}>Refresh summary</button>
      </>}
    </article>
  );
}

export default function MatchAI({ board: { match, innings } }: { board: Scoreboard }) {
  const id = match._id;
  const [question, setQuestion] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const [ask, result] = aiApi.useAskMutation();
  const summaries = aiApi.useInningsListQuery({
    id, stage: match.currentInnings + '-' + innings?.status,
  }, { skip: match.currentInnings < 2 && innings?.status !== 'COMPLETED' });
  const suggestions = ['Where is the match being played?'];
  if (innings?.status === 'IN_PROGRESS' && innings.striker && innings.nonStriker) {
    suggestions.push('Who is batting right now?');
  }
  if (innings?.legalBalls) suggestions.push('What is the current run rate?', 'Who scored the most runs?');

  return (
    <section className="panel space-y-4" aria-labelledby="ask-heading">
      <h2 id="ask-heading" className="text-lg font-bold">Ask the Match</h2>
      <form className="space-y-3" onSubmit={async event => {
        event.preventDefault();
        if (sending.current || !question.trim()) return;
        sending.current = true;
        try {
          await ask({ id, question: question.trim() });
        } finally {
          sending.current = false;
        }
      }}>
        <div className="flex flex-wrap gap-2">
          {suggestions.map(text => <button key={text} type="button" className={control}
            onClick={() => { setQuestion(text); input.current?.focus(); }}>{text}</button>)}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="question">Question about this match</label>
          <input className="min-h-11 min-w-0 flex-1 rounded-xl border px-3 focus-visible:outline-2"
            ref={input} id="question" required maxLength={400} placeholder="Ask about the score or players"
            value={question} onChange={event => setQuestion(event.target.value)} />
          <button className={control + ' bg-emerald-800 text-white'} disabled={!question.trim() || result.isLoading}>
            {result.isLoading ? 'Asking…' : 'Ask'}
          </button>
        </div>
      </form>
      <VoiceControls answer={result.data?.answer} fill={text => {
        setQuestion(text);
        input.current?.focus();
      }} />
      <div aria-live="polite" className="space-y-1 wrap-anywhere">
        {result.originalArgs && <p><strong>You · </strong>{result.originalArgs.question}</p>}
        {result.data && <p><strong>Answer · </strong>{result.data.answer}</p>}
        {result.error && <p role="alert">{askError(result.error)}</p>}
      </div>
      {summaries.isLoading && <p role="status">Checking completed innings…</p>}
      {summaries.isError && <button className={control} onClick={() => summaries.refetch()}>Retry innings list</button>}
      {summaries.currentData?.map(row => <Recap key={row.inningsNumber} id={id}
        innings={row.inningsNumber} team={match[row.battingTeam].name} />)}
    </section>
  );
}
