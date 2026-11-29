import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Keyboard,
  Pause,
  PenTool,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { AppSettings, Flashcard, Stroke, StudyLog } from '../types';
import { dbAll, dbDel, dbPut, uid } from '../db/studyDb';
import { recognizeStrokesOffline } from '../ocr/handwritingOcr';
import { FlashcardWritePad } from '../components/FlashcardWritePad';

interface StudyToolsScreenProps {
  settings: AppSettings;
  onToggleFingerDraw?: () => void;
  onToast: (msg: string) => void;
  onDataChange: () => void;
}

const PRESETS = [
  { label: 'Focus 25m', mins: 25 },
  { label: 'Deep 50m', mins: 50 },
  { label: 'Quick 15m', mins: 15 },
  { label: 'Break 5m', mins: 5 },
];

export const StudyToolsScreen: React.FC<StudyToolsScreenProps> = ({
  settings,
  onToggleFingerDraw,
  onToast,
  onDataChange,
}) => {
  const [tab, setTab] = useState<'timer' | 'cards'>('timer');

  // Timer state
  const [durationMins, setDurationMins] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [timerSubjectId, setTimerSubjectId] = useState(settings.subjects[0]?.id || 'phy');
  const [logs, setLogs] = useState<StudyLog[]>([]);
  const timerRef = useRef<number | null>(null);

  // Flashcards state
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [cardSubjectFilter, setCardSubjectFilter] = useState<string>('all');
  const [quizIndex, setQuizIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Write-to-Answer Review Pad state
  const [showAnswerPad, setShowAnswerPad] = useState(false);
  const [answerStrokes, setAnswerStrokes] = useState<Stroke[]>([]);
  const [answerOcrText, setAnswerOcrText] = useState('');

  // Create Flashcard state (Write with OCR vs Type)
  const [createMode, setCreateMode] = useState<'write' | 'type'>('write');
  const [newSubject, setNewSubject] = useState(settings.subjects[0]?.id || 'phy');
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');
  const [frontStrokes, setFrontStrokes] = useState<Stroke[]>([]);
  const [backStrokes, setBackStrokes] = useState<Stroke[]>([]);
  const [savingCard, setSavingCard] = useState(false);

  useEffect(() => {
    dbAll<StudyLog>('logs').then((all) => setLogs(all.sort((a, b) => b.createdAt - a.createdAt)));
    dbAll<Flashcard>('flashcards').then((all) => setCards(all));
  }, []);

  useEffect(() => {
    if (!running) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    timerRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          logCompletedMinutes(durationMins);
          onToast(`Session complete: ${durationMins} minutes logged`);
          return durationMins * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, durationMins]);

  const logCompletedMinutes = async (mins: number) => {
    const today = new Date().toISOString().slice(0, 10);
    const entry: StudyLog = {
      id: uid(),
      date: today,
      minutes: mins,
      subjectId: timerSubjectId,
      createdAt: Date.now(),
    };
    await dbPut('logs', entry);
    setLogs((prev) => [entry, ...prev]);
  };

  const selectPreset = (mins: number) => {
    setRunning(false);
    setDurationMins(mins);
    setSecondsLeft(mins * 60);
  };

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');

  const todayKey = new Date().toISOString().slice(0, 10);
  const todayMinutes = logs
    .filter((l) => l.date === todayKey)
    .reduce((acc, l) => acc + l.minutes, 0);
  const totalMinutes = logs.reduce((acc, l) => acc + l.minutes, 0);

  const visibleCards = cards.filter(
    (c) => cardSubjectFilter === 'all' || c.subjectId === cardSubjectFilter
  );
  const currentCard = visibleCards[quizIndex % Math.max(1, visibleCards.length)];

  const resetReviewAttempt = () => {
    setFlipped(false);
    setAnswerStrokes([]);
    setAnswerOcrText('');
  };

  const handleReviewCard = async (knewIt: boolean) => {
    if (!currentCard) return;
    const nextBox = knewIt ? Math.min(5, currentCard.box + 1) : 1;
    const updated: Flashcard = {
      ...currentCard,
      box: nextBox,
      nextReview: Date.now() + nextBox * 86400000,
    };
    await dbPut('flashcards', updated);
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    resetReviewAttempt();
    setQuizIndex((i) => (i + 1) % Math.max(1, visibleCards.length));
  };

  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCard) return;
    setSavingCard(true);
    try {
      let resolvedFront = newFront.trim();
      let resolvedBack = newBack.trim();

      if (!resolvedFront && frontStrokes.some((s) => s.tool === 'pen')) {
        resolvedFront = (await recognizeStrokesOffline(frontStrokes)).trim();
      }
      if (!resolvedBack && backStrokes.some((s) => s.tool === 'pen')) {
        resolvedBack = (await recognizeStrokesOffline(backStrokes)).trim();
      }

      if (!resolvedFront || !resolvedBack) {
        onToast('Write or type both Front and Back before adding the flashcard');
        return;
      }

      const card: Flashcard = {
        id: uid(),
        subjectId: newSubject,
        front: resolvedFront,
        back: resolvedBack,
        frontStrokes: frontStrokes.length > 0 ? frontStrokes : undefined,
        backStrokes: backStrokes.length > 0 ? backStrokes : undefined,
        box: 1,
        nextReview: Date.now(),
        createdAt: Date.now(),
      };
      await dbPut('flashcards', card);
      setCards((prev) => [card, ...prev]);
      setNewFront('');
      setNewBack('');
      setFrontStrokes([]);
      setBackStrokes([]);
      onDataChange();
      onToast('Flashcard saved with OCR text');
    } finally {
      setSavingCard(false);
    }
  };

  const handleDeleteCard = async (id: string) => {
    await dbDel('flashcards', id);
    setCards((prev) => prev.filter((c) => c.id !== id));
    resetReviewAttempt();
    onDataChange();
    onToast('Flashcard deleted');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-8">
      {/* Segmented View Toggle */}
      <div className="slate-card flex gap-2 p-2">
        <button
          type="button"
          onClick={() => setTab('timer')}
          className={`min-h-[46px] flex-1 rounded-xl text-base font-medium transition whitespace-nowrap ${
            tab === 'timer' ? 'bg-[var(--inv)] text-[var(--invt)]' : 'text-[var(--mute)] hover:text-[var(--ink)]'
          }`}
        >
          Study Timer &amp; Log
        </button>
        <button
          type="button"
          onClick={() => setTab('cards')}
          className={`min-h-[46px] flex-1 rounded-xl text-base font-medium transition whitespace-nowrap ${
            tab === 'cards' ? 'bg-[var(--inv)] text-[var(--invt)]' : 'text-[var(--mute)] hover:text-[var(--ink)]'
          }`}
        >
          Flashcards ({cards.length})
        </button>
      </div>

      {tab === 'timer' ? (
        <div className="space-y-4">
          <div className="slate-card p-6 text-center">
            <div className="mb-4 flex flex-wrap justify-center gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => selectPreset(p.mins)}
                  className={`min-h-[42px] rounded-full px-4 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                    durationMins === p.mins ? 'slate-btn-or' : 'slate-btn'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="my-6 font-serif-display italic text-6xl tracking-tight text-[var(--ink)] tabular-nums sm:text-7xl">
              {minsDisplay}:{secsDisplay}
            </div>

            <div className="mx-auto mb-5 max-w-xs">
              <select
                aria-label="Subject for study timer"
                value={timerSubjectId}
                onChange={(e) => setTimerSubjectId(e.target.value)}
                className="slate-input min-h-[44px] w-full px-3 text-base"
              >
                {settings.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.icon} {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                className="slate-btn-inv flex min-h-[48px] items-center gap-2 rounded-full px-7 text-base font-semibold whitespace-nowrap shrink-0"
              >
                {running ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                {running ? 'Pause' : 'Start Focus'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRunning(false);
                  setSecondsLeft(durationMins * 60);
                }}
                className="slate-btn flex min-h-[48px] items-center gap-2 rounded-full px-5 text-base font-medium whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-5 w-5" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  const elapsed = Math.max(1, Math.round((durationMins * 60 - secondsLeft) / 60));
                  logCompletedMinutes(elapsed);
                  setRunning(false);
                  setSecondsLeft(durationMins * 60);
                  onToast(`Logged ${elapsed} study minutes`);
                }}
                className="slate-btn-or flex min-h-[48px] items-center gap-2 rounded-full px-5 text-base font-semibold whitespace-nowrap shrink-0"
              >
                <Check className="h-5 w-5" />
                Log Now
              </button>
            </div>
          </div>

          {/* Study Log Summary */}
          <div className="grid grid-cols-2 gap-4">
            <div className="slate-card p-5">
              <div className="text-sm text-[var(--mute)]">Today&rsquo;s Study Time</div>
              <div className="mt-1 text-3xl font-semibold text-[var(--ink)] tabular-nums">
                {todayMinutes} min
              </div>
            </div>
            <div className="slate-card p-5">
              <div className="text-sm text-[var(--mute)]">Total Logged</div>
              <div className="mt-1 text-3xl font-semibold text-[var(--ink)] tabular-nums">
                {totalMinutes} min
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Subject Filter */}
          <div className="slate-card flex flex-wrap gap-1.5 p-3">
            <button
              type="button"
              onClick={() => {
                setCardSubjectFilter('all');
                setQuizIndex(0);
                resetReviewAttempt();
              }}
              className={`min-h-[40px] rounded-xl px-3 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                cardSubjectFilter === 'all' ? 'slate-btn-inv' : 'slate-btn'
              }`}
            >
              All
            </button>
            {settings.subjects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setCardSubjectFilter(s.id);
                  setQuizIndex(0);
                  resetReviewAttempt();
                }}
                className={`min-h-[40px] rounded-xl px-3 text-sm font-medium transition whitespace-nowrap shrink-0 ${
                  cardSubjectFilter === s.id ? 'slate-btn-or' : 'slate-btn'
                }`}
              >
                {s.icon} {s.name}
              </button>
            ))}
          </div>

          {/* Active Flashcard Review + Write-Your-Answer OCR Pad */}
          {currentCard ? (
            <div className="slate-card space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mute)] tabular-nums">
                <span>
                  Card {(quizIndex % visibleCards.length) + 1} of {visibleCards.length} · Box {currentCard.box}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowAnswerPad((v) => !v)}
                    className={`flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 font-medium whitespace-nowrap shrink-0 transition ${
                      showAnswerPad ? 'slate-btn-or' : 'slate-btn'
                    }`}
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    {showAnswerPad ? 'Hide Write Answer' : 'Write Answer (OCR)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCard(currentCard.id)}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-[var(--danger)] transition hover:bg-[var(--danger-bg)] whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="slate-subcard flex min-h-[168px] w-full flex-col items-center justify-center p-6 text-center transition"
              >
                <span className="mb-2 text-xs font-medium text-[var(--mute)]">
                  {flipped ? 'Answer (tap to flip)' : 'Question (tap to reveal)'}
                </span>
                <span className="text-xl font-medium leading-relaxed text-[var(--ink)]">
                  {flipped ? currentCard.back : currentCard.front}
                </span>
              </button>

              {showAnswerPad && (
                <FlashcardWritePad
                  label="Your Handwritten Answer (OCR)"
                  strokes={answerStrokes}
                  textValue={answerOcrText}
                  fingerDraw={!!settings.fingerDraw}
                  onToggleFingerDraw={onToggleFingerDraw}
                  onChangeStrokes={setAnswerStrokes}
                  onRecognizedText={setAnswerOcrText}
                  onTextChange={setAnswerOcrText}
                  onToast={onToast}
                  placeholder="Write your answer on the card above — OCR converts it to text here"
                />
              )}

              <div className="flex justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => handleReviewCard(false)}
                  className="slate-btn min-h-[46px] flex-1 rounded-xl text-base font-medium"
                >
                  Review Again
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewCard(true)}
                  className="slate-btn-or min-h-[46px] flex-1 rounded-xl text-base font-semibold"
                >
                  Got It
                </button>
              </div>
            </div>
          ) : (
            <div className="slate-card p-10 text-center text-[var(--mute)]">
              No flashcards in this subject yet. Write or type one below!
            </div>
          )}

          {/* Create New Flashcard */}
          <form onSubmit={handleAddCard} className="slate-card space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif-display italic text-xl text-[var(--ink)]">Create Flashcard</h3>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Flashcard subject"
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  className="slate-input min-h-[40px] px-3 text-sm"
                >
                  {settings.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.icon} {s.name}
                    </option>
                  ))}
                </select>

                <div className="slate-subcard flex items-center gap-1 p-1">
                  <button
                    type="button"
                    onClick={() => setCreateMode('write')}
                    className={`flex min-h-[34px] items-center gap-1 rounded-lg px-3 text-xs font-medium transition whitespace-nowrap ${
                      createMode === 'write'
                        ? 'bg-[var(--inv)] text-[var(--invt)]'
                        : 'text-[var(--mute)]'
                    }`}
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    Write (OCR)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateMode('type')}
                    className={`flex min-h-[34px] items-center gap-1 rounded-lg px-3 text-xs font-medium transition whitespace-nowrap ${
                      createMode === 'type'
                        ? 'bg-[var(--inv)] text-[var(--invt)]'
                        : 'text-[var(--mute)]'
                    }`}
                  >
                    <Keyboard className="h-3.5 w-3.5" />
                    Type
                  </button>
                </div>
              </div>
            </div>

            {createMode === 'write' ? (
              <div className="grid gap-3 md:grid-cols-2">
                <FlashcardWritePad
                  label="Front (Question)"
                  strokes={frontStrokes}
                  textValue={newFront}
                  fingerDraw={!!settings.fingerDraw}
                  onToggleFingerDraw={onToggleFingerDraw}
                  onChangeStrokes={setFrontStrokes}
                  onRecognizedText={setNewFront}
                  onTextChange={setNewFront}
                  onToast={onToast}
                  placeholder="Write question above — OCR text fills here"
                />
                <FlashcardWritePad
                  label="Back (Answer)"
                  strokes={backStrokes}
                  textValue={newBack}
                  fingerDraw={!!settings.fingerDraw}
                  onToggleFingerDraw={onToggleFingerDraw}
                  onChangeStrokes={setBackStrokes}
                  onRecognizedText={setNewBack}
                  onTextChange={setNewBack}
                  onToast={onToast}
                  placeholder="Write answer above — OCR text fills here"
                />
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={newFront}
                  onChange={(e) => setNewFront(e.target.value)}
                  placeholder="Question / Front"
                  className="slate-input min-h-[46px] px-3 text-base"
                />
                <input
                  type="text"
                  value={newBack}
                  onChange={(e) => setNewBack(e.target.value)}
                  placeholder="Answer / Formula / Definition"
                  className="slate-input min-h-[46px] px-3 text-base"
                />
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingCard}
                className="slate-btn-or flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-5 text-sm font-semibold whitespace-nowrap disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {savingCard ? 'Converting & Saving...' : 'Add Flashcard'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
