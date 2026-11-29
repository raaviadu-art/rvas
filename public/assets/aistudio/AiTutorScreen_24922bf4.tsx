import React, { useEffect, useState } from 'react';
import { BookOpen, BookmarkPlus, Bot, PenTool, Send } from 'lucide-react';
import type { AppSettings, BookItem, Flashcard, RouteEntry, Subject } from '../types';
import { askOfflineAi, type OfflineAiResponse } from '../ai/offlineAi';
import { dbAll, dbPut, uid } from '../db/studyDb';
import { StylusCanvas } from '../components/StylusCanvas';
import type { PaperStyle, Stroke } from '../types';

interface ChatItem {
  id: string;
  role: 'user' | 'ai';
  text: string;
  details?: OfflineAiResponse;
}

interface AiTutorScreenProps {
  settings: AppSettings;
  initialSubject?: Subject;
  initialPrompt?: string;
  onToggleFingerDraw: () => void;
  onNavigate: (route: RouteEntry) => void;
  onToast: (msg: string) => void;
  onDataChange: () => void;
}

const QUICK_PROMPTS = [
  "Explain Newton's second law",
  'Solve x^2 - 5x + 6 = 0',
  '2x + 7 = 19',
  'What is photosynthesis?',
  "Ohm's law formula",
  'Convert 5 km to m',
];

export const AiTutorScreen: React.FC<AiTutorScreenProps> = ({
  settings,
  initialSubject,
  initialPrompt,
  onToggleFingerDraw,
  onNavigate,
  onToast,
  onDataChange,
}) => {
  const [subjectId, setSubjectId] = useState<string>(initialSubject?.id || 'all');
  const [focusedBookId, setFocusedBookId] = useState<string>('all');
  const [textbooks, setTextbooks] = useState<BookItem[]>([]);
  const [input, setInput] = useState(initialPrompt || '');
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [scratchStrokes, setScratchStrokes] = useState<Stroke[]>([]);
  const [scratchPaper, setScratchPaper] = useState<PaperStyle>('grid');
  const [messages, setMessages] = useState<ChatItem[]>([
    {
      id: 'welcome',
      role: 'ai',
      text: 'Novi AI ready. Ask any question—I search your imported Textbooks page-by-page, your Notebook notes, Flashcards, and built-in formulas 100% offline.',
    },
  ]);

  useEffect(() => {
    dbAll<BookItem>('books').then((all) => {
      setTextbooks(all.filter((b) => b.kind === 'textbook'));
    });
  }, []);

  const sendQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const userMsg: ChatItem = { id: uid(), role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    const resp = await askOfflineAi(trimmed, subjectId, settings.subjects, focusedBookId);
    const aiMsg: ChatItem = {
      id: uid(),
      role: 'ai',
      text: resp.answer,
      details: resp,
    };
    setMessages((prev) => [...prev, aiMsg]);
  };

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      sendQuestion(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveAsFlashcard = async (card: { front: string; back: string; subjectId: string }) => {
    const fc: Flashcard = {
      id: uid(),
      subjectId: card.subjectId,
      front: card.front,
      back: card.back,
      box: 1,
      nextReview: Date.now(),
      createdAt: Date.now(),
    };
    await dbPut('flashcards', fc);
    onDataChange();
    onToast('Saved to Study Tools flashcards');
  };

  return (
    <div className="mx-auto flex h-full max-w-5xl flex-col gap-3 pb-4">
      {/* Subject Context Filter + Stylus Scratchpad Toggle */}
      <div className="slate-card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubjectId('all')}
            className={`min-h-[40px] rounded-xl px-3 text-sm font-medium transition whitespace-nowrap ${
              subjectId === 'all' ? 'slate-btn-inv' : 'slate-btn'
            }`}
          >
            All Subjects
          </button>
          {settings.subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSubjectId(s.id)}
              className={`min-h-[40px] rounded-xl px-3 text-sm font-medium transition whitespace-nowrap ${
                subjectId === s.id ? 'slate-btn-or' : 'slate-btn'
              }`}
            >
              {s.icon} {s.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="slate-subcard flex items-center gap-1.5 px-2.5">
            <BookOpen className="h-4 w-4 text-[var(--or)]" />
            <select
              aria-label="Textbook source filter"
              value={focusedBookId}
              onChange={(e) => setFocusedBookId(e.target.value)}
              className="min-h-[40px] max-w-[190px] bg-transparent text-xs font-medium text-[var(--ink)] focus:outline-none"
            >
              <option value="all">All Textbooks ({textbooks.length})</option>
              {textbooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowScratchpad((v) => !v)}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium whitespace-nowrap ${
              showScratchpad ? 'slate-btn-or' : 'slate-btn'
            }`}
          >
            <PenTool className="h-4 w-4" />
            {showScratchpad ? 'Hide Stylus Pad' : 'Stylus Scratchpad'}
          </button>
        </div>
      </div>

      {/* Optional Stylus Scratchpad */}
      {showScratchpad && (
        <div className="slate-card p-3">
          <StylusCanvas
            strokes={scratchStrokes}
            paper={scratchPaper}
            fingerDraw={!!settings.fingerDraw}
            onToggleFingerDraw={onToggleFingerDraw}
            onChangeStrokes={setScratchStrokes}
            onChangePaper={setScratchPaper}
            onToast={onToast}
          />
        </div>
      )}

      {/* Conversation Thread */}
      <div className="slate-card flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-4 py-3 text-base leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[var(--inv)] text-[var(--invt)]'
                  : 'slate-subcard text-[var(--ink)]'
              }`}
            >
              {m.role === 'ai' && (
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--or)]">
                  <Bot className="h-4 w-4" />
                  Novi AI
                </div>
              )}

              <div className="whitespace-pre-wrap">{m.text}</div>

              {m.details?.formula && (
                <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3.5 py-2.5 font-mono text-sm text-[var(--ink)]">
                  <span className="font-sans text-xs font-semibold text-[var(--mute)]">Formula: </span>
                  {m.details.formula}
                </div>
              )}

              {m.details?.steps && m.details.steps.length > 0 && (
                <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-[var(--mute)]">
                  {m.details.steps.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ol>
              )}

              {m.details?.example && (
                <div className="mt-2.5 text-sm text-[var(--ink)]">
                  <strong>Example:</strong> {m.details.example}
                </div>
              )}

              {m.details?.citations && m.details.citations.length > 0 && (
                <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                  <div className="mb-1.5 text-xs font-medium text-[var(--mute)]">
                    Related offline sources:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {m.details.citations.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          if (c.kind === 'notebook' && c.subjectId) {
                            const subj = settings.subjects.find((s) => s.id === c.subjectId);
                            if (subj) {
                              onNavigate({
                                name: 'notebook',
                                title: `${subj.name} Notebook`,
                                subject: subj,
                                initialId: c.id,
                              });
                            }
                          } else if (c.kind === 'book') {
                            onNavigate({
                              name: 'textbooks',
                              title: 'My Textbooks',
                              initialId: c.id,
                              initialPage: c.page,
                            });
                          }
                        }}
                        className="slate-btn min-h-[36px] rounded-lg px-2.5 py-1 text-left text-xs font-medium text-[var(--or)]"
                      >
                        {c.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {m.details?.suggestedCard && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => saveAsFlashcard(m.details!.suggestedCard!)}
                    className="slate-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium"
                  >
                    <BookmarkPlus className="h-4 w-4 text-[var(--or)]" />
                    Save as Flashcard
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            type="button"
            onClick={() => sendQuestion(qp)}
            className="slate-btn min-h-[38px] rounded-xl px-3 text-xs font-medium"
          >
            {qp}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a doubt, formula, or math equation (works offline)..."
          className="slate-input min-h-[48px] flex-1 bg-[var(--card)] px-4 text-base"
        />
        <button
          type="submit"
          className="slate-btn-or flex min-h-[48px] items-center gap-2 rounded-full px-6 text-base font-semibold whitespace-nowrap shrink-0"
        >
          <Send className="h-4 w-4" />
          Ask
        </button>
      </form>
    </div>
  );
};
