import { useId, useRef, useState } from "react";
import type { AiLearning } from "@/lib/vocabulary/schema";

const textStyle = { margin: 0, font: "400 13px/1.65 var(--font-atlas-sans), system-ui, sans-serif", color: "#D8D3C8" };
const labelStyle = { ...textStyle, fontSize: 11, color: "#94A0B4" };

export function AiLearningCard({ card }: { card: AiLearning }) {
  return <section aria-label="AI-generated learning" style={{ display: "flex", flexDirection: "column", gap: 12, padding: 14, border: "1px solid rgba(203,185,233,.25)", borderRadius: 12, background: "rgba(203,185,233,.05)" }}>
    <div><h3 style={{ ...textStyle, fontWeight: 600, color: "#CBB9E9" }}>AI-generated learning</h3><p style={labelStyle}>Not editorially verified.</p></div>
    {card.note && <p style={textStyle}>{card.note}</p>}
    {card.example && <div><p style={labelStyle}>Illustrative example</p><p style={textStyle}>{card.example}</p></div>}
    {card.patterns.length > 0 && <div><h4 style={labelStyle}>Patterns</h4>{card.patterns.map((item, i) => <div key={i} style={{ marginTop: 8 }}><p style={{ ...textStyle, fontWeight: 600 }}>{item.text}</p>{item.example && <p style={textStyle}>Illustrative example: {item.example}</p>}</div>)}</div>}
    {card.collocations.length > 0 && <div><h4 style={labelStyle}>Phrases</h4>{card.collocations.map((item, i) => <div key={i} style={{ marginTop: 8 }}><p style={{ ...textStyle, fontWeight: 600 }}>{item.text}</p>{item.example && <p style={textStyle}>Illustrative example: {item.example}</p>}</div>)}</div>}
    {card.mistake && <div><h4 style={labelStyle}>Suggested correction</h4><p style={textStyle}>{card.mistake.incorrect} → {card.mistake.correction}</p><p style={textStyle}>{card.mistake.explanation}</p></div>}
    {card.question && <div><h4 style={labelStyle}>Try it</h4><p style={textStyle}>{card.question}</p>{card.answer && <details key={`${card.proposalId}-${card.contextHash}`} style={{ marginTop: 8 }}><summary className="word-learning-drawer-focus" style={{ ...textStyle, cursor: "pointer", minHeight: 44, alignContent: "center" }}>Show answer</summary><p style={{ ...textStyle, fontWeight: 600 }}>{card.answer}</p>{card.explanation && <p style={textStyle}>{card.explanation}</p>}</details>}</div>}
    {card.audio && <ListeningSample sample={card.audio} />}
  </section>;
}

function ListeningSample({ sample }: { sample: NonNullable<AiLearning["audio"]> }) {
  const playerId = useId();
  const [expanded, setExpanded] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);

  async function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) { audio.pause(); return; }
    setError(false);
    if (audio.error) audio.load();
    try {
      await audio.play();
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setError(true);
    }
  }

  return <div style={{ display: "grid", gap: 6 }}>
    <h4 style={labelStyle}>AI voice · pronunciation not verified</h4>
    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
      <button className="word-learning-drawer-focus" type="button" onClick={toggle}
        style={{ minHeight: 44, padding: "6px 12px", borderRadius: 10, border: "1px solid #525069", background: "#191b2b", color: "#e5d8f6", cursor: "pointer" }}>
        {playing ? "Pause recording" : error ? "Retry recording" : "Play recording"}
      </button>
      <button type="button" aria-expanded={expanded} aria-controls={playerId} onClick={() => setExpanded(value => !value)}
        style={{ ...labelStyle, minHeight: 44, background: "none", border: 0, cursor: "pointer" }}>Playback controls</button>
    </div>
    {error && <p role="status" style={labelStyle}>The recording could not play.</p>}
    <p style={textStyle}><span style={labelStyle}>Transcript · </span>{sample.transcript}</p>
    {sample.corpusUrl && <a href={sample.corpusUrl} target="_blank" rel="noreferrer" style={{ ...labelStyle, color: "#BFD9F2" }}>Transcript source: Tatoeba · CC0</a>}
    <audio id={playerId} ref={audioRef} controls={expanded} preload="none" src={sample.url} aria-label="AI-generated listening sample"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onError={() => { setPlaying(false); setError(true); }} style={{ width: "100%", colorScheme: "dark" }} />
  </div>;
}
