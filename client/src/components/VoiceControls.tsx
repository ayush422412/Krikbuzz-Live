import { useEffect, useRef, useState } from 'react';

interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  abort(): void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export default function VoiceControls({ answer, fill }: { answer?: string; fill: (question: string) => void }) {
  const browser = typeof window !== 'undefined' ? window as SpeechWindow : undefined;
  const Recognizer = browser?.SpeechRecognition ?? browser?.webkitSpeechRecognition;
  const synthesis = browser?.speechSynthesis;
  const mic = useRef<Recognition | null>(null);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    function stop() {
      const current = mic.current;
      mic.current = null;
      current?.abort();
      if (utterance.current) {
        utterance.current = null;
        synthesis?.cancel();
      }
      setSpeaking(false);
      setListening(false);
    }
    window.addEventListener('pagehide', stop);
    return () => { window.removeEventListener('pagehide', stop); stop(); };
  }, [answer, synthesis]);

  function listen() {
    if (!Recognizer) return;
    setNotice('');
    if (mic.current) {
      const current = mic.current;
      mic.current = null;
      current.abort();
      setListening(false);
      return;
    }
    try {
      const session = new Recognizer();
      mic.current = session;
      session.continuous = false;
      session.interimResults = false;
      session.lang = 'en-IN';
      function finish(message: string) {
        if (mic.current !== session) return;
        mic.current = null;
        setListening(false);
        setNotice(message);
      }
      session.onresult = event => {
        if (mic.current !== session) return;
        const text = event.results[0]?.[0]?.transcript.trim();
        if (text) fill(text.slice(0, 400));
        finish(text ? 'Review your question before pressing Ask.' : 'No speech detected. Try again or type.');
        session.abort();
      };
      session.onerror = event => {
        switch (event.error) {
          case 'not-allowed': return finish('Microphone access denied. Allow microphone access in site settings.');
          case 'audio-capture': return finish('No microphone available. Check your input device.');
          case 'network': return finish('Browser speech service unreachable. Check your connection or type instead.');
          case 'service-not-allowed': return finish('Your browser blocked speech recognition. Try Chrome or type instead.');
          case 'no-speech': return finish('No speech detected. Try again or type.');
          default: finish('Couldn’t recognize speech. Try again or type.');
        }
      };
      session.onend = () => finish('No speech detected. Try again or type.');
      setListening(true);
      session.start();
    } catch {
      mic.current = null;
      setListening(false);
      setNotice('Voice input unavailable. Type your question instead.');
    }
  }

  function speak() {
    if (!synthesis || !answer?.trim()) return;
    setNotice('');
    if (utterance.current) {
      utterance.current = null;
      synthesis.cancel();
      setSpeaking(false);
      return;
    }
    try {
      const line = new SpeechSynthesisUtterance(answer);
      utterance.current = line;
      line.onend = line.onerror = (event: Event) => {
        if (utterance.current !== line) return;
        utterance.current = null;
        setSpeaking(false);
        if (event.type === 'error') setNotice('Couldn’t read the answer aloud.');
      };
      setSpeaking(true);
      synthesis.speak(line);
    } catch {
      utterance.current = null;
      setSpeaking(false);
      setNotice('Speech playback unavailable.');
    }
  }

  const style = 'min-h-11 rounded-xl border px-3 font-semibold disabled:opacity-50';
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {Recognizer ? <button type="button" className={style} onClick={listen} disabled={speaking}>
        {listening ? 'Cancel listening' : 'Use microphone'}
      </button> : <span>Voice input unavailable. Type your question above.</span>}
      {answer && (synthesis && typeof SpeechSynthesisUtterance !== 'undefined'
        ? <button type="button" className={style} onClick={speak} disabled={listening}>
          {speaking ? 'Stop speaking' : 'Speak answer'}
        </button> : <span>Speech playback unavailable.</span>)}
      <span role="status">{listening ? 'Listening…' : notice}</span>
    </div>
  );
}
