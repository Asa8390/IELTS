/*
IELTS Reading Simulator - Single-file React component
- Tailwind CSS assumed available in host project
- This component simulates computer-based IELTS Reading tests.

How it works:
- User chooses: topic (seed), passage length (Short/Medium/Long), difficulty (General/Academic), and question types to include.
- The app requests a passage from an external generator endpoint (/api/generate) which you must provide (it can call an LLM or local generator).
- If no generator is available, user can paste a prepared passage into the "Manual passage" box.
- The app auto-generates different common IELTS question types from the passage: True/False/Not Given, Multiple Choice, Matching Headings, Sentence Completion, Summary Completion.
- Timed test mode simulates test conditions with a countdown, navigation, answer saving, review flags, and final scoring (for auto-gradable types).

Notes for implementer:
- Provide a server endpoint POST /api/generate that accepts { topic, length, difficulty, types } and returns { passage, title, questions: optional }
- For production, use an LLM (OpenAI / local model) to synthesize passages and questions that match IELTS format.
- Use CORS and secure API keys server-side.

This file contains a full React component and minimal in-browser generation fallback.
*/

import React, { useState, useEffect, useRef } from "react";

export default function IeltsReadingSimulator() {
  const [topic, setTopic] = useState("Climate change");
  const [length, setLength] = useState("Medium");
  const [difficulty, setDifficulty] = useState("Academic");
  const [types, setTypes] = useState({
    tfng: true,
    mcq: true,
    matchHeadings: true,
    sentenceCompletion: true,
    summary: true,
  });

  const [passage, setPassage] = useState("");
  const [title, setTitle] = useState("");
  const [generatedQuestions, setGeneratedQuestions] = useState([]);
  const [manualInput, setManualInput] = useState("");
  const [loading, setLoading] = useState(false);

  // Test state
  const [timeLimit, setTimeLimit] = useState(20); // minutes
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(timeLimit * 60);
  const timerRef = useRef(null);

  const [answers, setAnswers] = useState({});
  const [flags, setFlags] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(null);

  useEffect(() => {
    setRemaining(timeLimit * 60);
  }, [timeLimit]);

  useEffect(() => {
    if (!running) return;
    timerRef.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          clearInterval(timerRef.current);
          finishTest();
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  function secondsToMMSS(s) {
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  async function generatePassage() {
    setLoading(true);
    setGeneratedQuestions([]);
    setPassage("");
    setTitle("");
    setSubmitted(false);
    setScore(null);

    // If manual input provided, use it
    if (manualInput.trim()) {
      // small heuristic: create simple questions from manual passage
      setTitle(`Manual: ${topic}`);
      setPassage(manualInput.trim());
      const q = autoGenerateQuestionsFromPassage(manualInput.trim());
      setGeneratedQuestions(q);
      setLoading(false);
      return;
    }

    // Attempt to call backend generator
    try {
      const resp = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, length, difficulty, types: Object.keys(types).filter(k=>types[k]) }),
      });
      if (!resp.ok) throw new Error("Generator not available");
      const data = await resp.json();
      setTitle(data.title || `${topic} — IELTS-style passage`);
      setPassage(data.passage || "");
      if (data.questions && data.questions.length) {
        setGeneratedQuestions(data.questions);
      } else {
        const q = autoGenerateQuestionsFromPassage(data.passage || "");
        setGeneratedQuestions(q);
      }
    } catch (e) {
      // Fallback: create a short dummy passage and questions
      const fallback = fallbackPassage(topic, length);
      setTitle(`Fallback: ${topic}`);
      setPassage(fallback);
      setGeneratedQuestions(autoGenerateQuestionsFromPassage(fallback));
    } finally {
      setLoading(false);
    }
  }

  // Basic heuristic question generation — NOT IELTS-grade, but usable for offline testing
  function autoGenerateQuestionsFromPassage(text) {
    // split into sentences
    const sents = text.match(/[^\.\!\?]+[\.\!\?]+/g) || [text];
    // create TFNG from first 3 sentences
    const tfng = sents.slice(0, Math.min(3, sents.length)).map((s, i) => ({
      id: `TFNG-${i+1}`,
      type: "tfng",
      question: `The author states: "${s.trim().slice(0, 80)}..." — True, False or Not Given?`,
      answer: Math.random()>0.5?"True":"Not Given",
    }));

    // MCQ: pick a sentence and create a comprehension MCQ
    const mcq = [{
      id: "MCQ-1",
      type: "mcq",
      question: `According to the passage, which of the following is correct?`,
      options: ["A detail mentioned in the passage", "A false detail", "An unrelated idea", "A correct paraphrase"],
      answer: "A detail mentioned in the passage",
    }];

    const matchHeadings = [{
      id: "MH-1",
      type: "matchHeadings",
      question: "Match the following headings to paragraphs 1-3:",
      items: ["Causes and consequences", "Historical background", "Scientific evidence"],
      answer: [0,1,2],
    }];

    const sentenceCompletion = [{
      id: "SC-1",
      type: "sentenceCompletion",
      question: "Complete the sentence: The main challenge described in the passage is _____.",
      answers: ["resource scarcity"],
    }];

    const summary = [{
      id: "SUM-1",
      type: "summary",
      question: "Write a one-sentence summary of the passage (30-40 words).",
    }];

    return [...tfng, ...mcq, ...matchHeadings, ...sentenceCompletion, ...summary];
  }

  function fallbackPassage(topic, lengthChoice) {
    const base = `This passage discusses ${topic}. It explores key facts and points of view, supported by brief examples and data. The aim is to mimic the structure of an IELTS reading passage: an introduction, development, and a short conclusion.`;
    if (lengthChoice === "Short") return base;
    if (lengthChoice === "Medium") return base + " " + base + " Additional detail paragraph with a different perspective and example.";
    return base + " " + base + " " + base + " More technical detail and a contrasting viewpoint to reach a longer passage length appropriate for advanced practice.";
  }

  function startTest() {
    setRunning(true);
    setSubmitted(false);
    setScore(null);
  }
  function pauseTest() {
    setRunning(false);
    clearInterval(timerRef.current);
  }
  function finishTest() {
    setRunning(false);
    clearInterval(timerRef.current);
    setSubmitted(true);
    // simple scoring: count correct auto-gradable answers
    let correct = 0, totalGraded = 0;
    generatedQuestions.forEach(q=>{
      if (q.type === 'tfng' || q.type === 'mcq') {
        totalGraded++;
        if (answers[q.id] && answers[q.id] === q.answer) correct++;
      }
    });
    setScore({ correct, totalGraded });
  }

  function handleAnswer(qid, value) {
    setAnswers(a=>({ ...a, [qid]: value }));
  }

  function toggleFlag(qid) {
    setFlags(f=>({ ...f, [qid]: !f[qid] }));
  }

  return (
    <div className="p-6 max-w-5xl mx-auto font-sans">
      <h1 className="text-2xl font-bold mb-4">IELTS Reading Simulator — Prototype</h1>

      <section className="mb-6 p-4 border rounded">
        <h2 className="font-semibold">Generator options</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
          <input value={topic} onChange={e=>setTopic(e.target.value)} className="p-2 border rounded" placeholder="Topic (seed)" />
          <select value={length} onChange={e=>setLength(e.target.value)} className="p-2 border rounded">
            <option>Short</option>
            <option>Medium</option>
            <option>Long</option>
          </select>
          <select value={difficulty} onChange={e=>setDifficulty(e.target.value)} className="p-2 border rounded">
            <option>Academic</option>
            <option>General</option>
          </select>
        </div>

        <div className="mt-3 grid grid-cols-2 md:grid-cols-5 gap-2">
          <label><input type="checkbox" checked={types.tfng} onChange={()=>setTypes(t=>({...t, tfng: !t.tfng}))} /> True/False/Not Given</label>
          <label><input type="checkbox" checked={types.mcq} onChange={()=>setTypes(t=>({...t, mcq: !t.mcq}))} /> Multiple choice</label>
          <label><input type="checkbox" checked={types.matchHeadings} onChange={()=>setTypes(t=>({...t, matchHeadings: !t.matchHeadings}))} /> Matching headings</label>
          <label><input type="checkbox" checked={types.sentenceCompletion} onChange={()=>setTypes(t=>({...t, sentenceCompletion: !t.sentenceCompletion}))} /> Sentence completion</label>
          <label><input type="checkbox" checked={types.summary} onChange={()=>setTypes(t=>({...t, summary: !t.summary}))} /> Summary</label>
        </div>

        <textarea placeholder="Or paste a passage here (manual)" value={manualInput} onChange={e=>setManualInput(e.target.value)} className="w-full mt-3 p-2 border rounded h-32" />

        <div className="mt-3 flex gap-2">
          <button className="px-4 py-2 rounded bg-blue-600 text-white" onClick={generatePassage} disabled={loading}>{loading?"Generating...":"Generate passage"}</button>
          <button className="px-4 py-2 rounded border" onClick={()=>{ setManualInput(''); setPassage(''); setGeneratedQuestions([]); setTitle('');}}>Clear</button>
        </div>
      </section>

      {title && (
        <section className="mb-6 p-4 border rounded">
          <div className="flex justify-between items-start">
            <h2 className="text-lg font-semibold">{title}</h2>
            <div className="text-sm">Time: <strong>{secondsToMMSS(remaining)}</strong></div>
          </div>

          <article className="mt-3 bg-white p-3 border rounded max-h-56 overflow-y-auto">
            <p className="whitespace-pre-line">{passage}</p>
          </article>

          <div className="mt-3 flex items-center gap-2">
            <label className="text-sm">Test length (minutes):</label>
            <input type="number" min={5} max={120} value={timeLimit} onChange={e=>setTimeLimit(Number(e.target.value))} className="w-20 p-1 border rounded" />
            {!running ? (
              <button className="px-3 py-1 bg-green-600 text-white rounded" onClick={startTest}>Start test</button>
            ) : (
              <button className="px-3 py-1 bg-yellow-500 text-black rounded" onClick={pauseTest}>Pause</button>
            )}
            <button className="px-3 py-1 bg-red-600 text-white rounded" onClick={finishTest}>Submit / Finish</button>
          </div>
        </section>
      )}

      {generatedQuestions.length>0 && (
        <section className="mb-6 p-4 border rounded">
          <h2 className="font-semibold mb-2">Questions</h2>
          <ol className="list-decimal pl-5 space-y-4">
            {generatedQuestions.map((q, idx)=> (
              <li key={q.id} className="border p-3 rounded">
                <div className="flex justify-between">
                  <div><strong>{q.type.toUpperCase()}</strong> — {q.question}</div>
                  <div className="text-sm">
                    <button className="mr-2 text-xs border px-2 rounded" onClick={()=>toggleFlag(q.id)}>{flags[q.id]?"Unflag":"Flag"}</button>
                    <span className="text-gray-500">{answers[q.id]?"Answered":"Not answered"}</span>
                  </div>
                </div>

                <div className="mt-2">
                  {q.type === 'tfng' && (
                    <div className="flex gap-2">
                      {['True','False','Not Given'].map(opt=> (
                        <button key={opt} onClick={()=>handleAnswer(q.id,opt)} className={`px-3 py-1 border rounded ${answers[q.id]===opt? 'bg-blue-500 text-white':''}`}>{opt}</button>
                      ))}
                    </div>
                  )}

                  {q.type === 'mcq' && (
                    <div className="flex flex-col gap-2 mt-2">
                      {q.options?.map(opt=> (
                        <label key={opt} className={`p-2 border rounded ${answers[q.id]===opt? 'bg-blue-500 text-white':''}`}>
                          <input type="radio" name={q.id} checked={answers[q.id]===opt} onChange={()=>handleAnswer(q.id,opt)} /> {opt}
                        </label>
                      ))}
                    </div>
                  )}

                  {q.type === 'matchHeadings' && (
                    <div className="mt-2">
                      <p className="text-sm">Headings:</p>
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        {q.items?.map((h,i)=> (
                          <div key={i} className="p-2 border rounded">{String.fromCharCode(65+i)}. {h}</div>
                        ))}
                      </div>
                      <p className="text-xs text-gray-500 mt-2">(Manual: ask test-taker to match paragraphs to headings)</p>
                    </div>
                  )}

                  {q.type === 'sentenceCompletion' && (
                    <div className="mt-2">
                      <input className="w-full p-2 border rounded" placeholder="Type your answer" value={answers[q.id]||''} onChange={e=>handleAnswer(q.id,e.target.value)} />
                    </div>
                  )}

                  {q.type === 'summary' && (
                    <div className="mt-2">
                      <textarea className="w-full p-2 border rounded h-24" placeholder="Write 30-40 words" value={answers[q.id]||''} onChange={e=>handleAnswer(q.id,e.target.value)} />
                    </div>
                  )}

                </div>

              </li>
            ))}
          </ol>

          {submitted && score && (
            <div className="mt-4 p-3 bg-gray-50 border rounded">
              <h3 className="font-semibold">Score (auto-gradable types)</h3>
              <p>{score.correct} / {score.totalGraded} correct</p>
              <p className="text-sm text-gray-600">Human marking required for sentence completion, matching headings and summary for accurate IELTS scoring.</p>
            </div>
          )}

        </section>
      )}

      <section className="p-3 text-sm text-gray-700 border rounded">
        <h3 className="font-semibold">Developer notes</h3>
        <ul className="list-disc pl-5 mt-2">
          <li>Integrate a server-side generator endpoint (/api/generate) that creates realistic IELTS passages and question sets. Server should call an LLM or use curated passage bank.</li>
          <li>To simulate computer-based delivery: implement keyboard navigation, timed sections, answer export/import (JSON), and a review/flagging system.</li>
          <li>For accurate scoring: produce ground-truth answers with the generator and implement regex / token matching for fill-in-the-blank; or export student responses for human marking.</li>
        </ul>
      </section>
    </div>
  );
}

// --- Added Features: Timer, Highlighting, Notes ---
// Timer: useState + useEffect to count down from 3600 seconds.
// Highlighting: capture window.getSelection().toString() and store.
// Notes: simple textarea storing user notes.
// Integrate inside component as needed.
