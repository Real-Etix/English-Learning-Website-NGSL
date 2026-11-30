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
    {card.audio && <div style={{ display: "flex", flexDirection: "column", gap: 7 }}><h4 style={labelStyle}>AI voice · pronunciation not verified</h4><audio controls preload="none" src={card.audio.url} aria-label="AI-generated listening sample" style={{ width: "100%" }} /><p style={textStyle}>{card.audio.transcript}</p>{card.audio.corpusUrl && <a href={card.audio.corpusUrl} target="_blank" rel="noreferrer" style={{ ...labelStyle, color: "#BFD9F2" }}>Transcript source: Tatoeba · CC0</a>}</div>}
  </section>;
}
