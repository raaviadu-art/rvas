import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, BookText, Bot, NotebookPen, Search as SearchIcon } from 'lucide-react';
import type { AppSettings, BookItem, Flashcard, NotebookPage, RouteEntry } from '../types';
import { dbAll, dbPut } from '../db/studyDb';
import { KNOWLEDGE_BASE } from '../ai/knowledgeBase';
import { recognizeStrokesOffline } from '../ocr/handwritingOcr';

interface SearchResult {
  id: string;
  kind: 'notebook' | 'textbook' | 'story' | 'flashcard' | 'curriculum';
  title: string;
  subtitle: string;
  snippet: string;
  subjectId?: string;
}

interface SearchScreenProps {
  settings: AppSettings;
  onNavigate: (route: RouteEntry) => void;
}

function excerptAround(text: string, queryLower: string, maxLen = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (!queryLower) return clean.slice(0, maxLen);
  const idx = clean.toLowerCase().indexOf(queryLower);
  if (idx === -1) return clean.slice(0, maxLen);
  const start = Math.max(0, idx - 45);
  const slice = clean.slice(start, start + maxLen);
  return (start > 0 ? '...' : '') + slice + (start + maxLen < clean.length ? '...' : '');
}

export const SearchScreen: React.FC<SearchScreenProps> = ({ settings, onNavigate }) => {
  const [query, setQuery] = useState('');
  const [pages, setPages] = useState<NotebookPage[]>([]);
  const [books, setBooks] = useState<BookItem[]>([]);
  const [cards, setCards] = useState<Flashcard[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [loadedPages, loadedBooks, loadedCards] = await Promise.all([
        dbAll<NotebookPage>('pages'),
        dbAll<BookItem>('books'),
        dbAll<Flashcard>('flashcards'),
      ]);
      if (!active) return;

      // Backfill OCR on any handwritten pages that haven't been indexed yet
      const enrichedPages: NotebookPage[] = [];
      for (const p of loadedPages) {
        if (p.ocrText === undefined && p.strokes.some((s) => s.tool === 'pen')) {
          const ocrText = await recognizeStrokesOffline(p.strokes);
          const updated: NotebookPage = { ...p, ocrText };
          await dbPut('pages', updated);
          enrichedPages.push(updated);
        } else {
          enrichedPages.push(p);
        }
      }
      if (!active) return;
      setPages(enrichedPages);
      setBooks(loadedBooks);
      setCards(loadedCards);
    })();
    return () => {
      active = false;
    };
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const subjectMap = new Map(settings.subjects.map((s) => [s.id, s.name]));
    const out: SearchResult[] = [];

    for (const p of pages) {
      const ocr = (p.ocrText || '').trim();
      const boxText = (p.textBoxes || [])
        .map((b) => b.text)
        .filter(Boolean)
        .join(' ')
        .trim();
      const note = [p.textNote, boxText].filter(Boolean).join(' ').trim();
      const hay = `${p.title} ${note} ${ocr}`.toLowerCase();
      if (!q || hay.includes(q)) {
        const matchedOcr = q && ocr.toLowerCase().includes(q);
        const matchedNote = q && note.toLowerCase().includes(q);
        const rawSnippet = matchedOcr
          ? excerptAround(ocr, q)
          : matchedNote
            ? excerptAround(note, q)
            : note || ocr || 'Handwritten stylus page';

        out.push({
          id: p.id,
          kind: 'notebook',
          title: p.title,
          subtitle: `${subjectMap.get(p.subjectId) || 'Notebook'} · ${p.strokes.length} strokes${
            matchedOcr || (!note && ocr) ? ' · Handwritten OCR' : ''
          }`,
          snippet: rawSnippet,
          subjectId: p.subjectId,
        });
      }
    }

    for (const b of books) {
      const hay = `${b.title} ${b.author || ''} ${b.extractedText}`.toLowerCase();
      if (!q || hay.includes(q)) {
        out.push({
          id: b.id,
          kind: b.kind,
          title: b.title,
          subtitle: `${b.kind === 'textbook' ? 'Textbook' : 'Library'} · ${b.format.toUpperCase()}`,
          snippet: excerptAround(b.extractedText || '', q, 160),
          subjectId: b.subjectId,
        });
      }
    }

    for (const f of cards) {
      const hay = `${f.front} ${f.back}`.toLowerCase();
      if (!q || hay.includes(q)) {
        out.push({
          id: f.id,
          kind: 'flashcard',
          title: f.front,
          subtitle: `Flashcard · ${subjectMap.get(f.subjectId) || 'Study'}`,
          snippet: f.back,
          subjectId: f.subjectId,
        });
      }
    }

    if (q.length >= 2) {
      for (const k of KNOWLEDGE_BASE) {
        const hay = `${k.topic} ${k.summary} ${k.keywords.join(' ')}`.toLowerCase();
        if (hay.includes(q)) {
          out.push({
            id: k.id,
            kind: 'curriculum',
            title: k.topic,
            subtitle: `Offline Reference · ${subjectMap.get(k.subjectId) || k.subjectId}`,
            snippet: k.summary,
            subjectId: k.subjectId,
          });
        }
      }
    }

    return out.slice(0, 40);
  }, [query, pages, books, cards, settings.subjects]);

  const openResult = (r: SearchResult) => {
    if (r.kind === 'notebook' && r.subjectId) {
      const subj = settings.subjects.find((s) => s.id === r.subjectId);
      if (subj) {
        onNavigate({
          name: 'notebook',
          title: `${subj.name} Notebook`,
          subject: subj,
          initialId: r.id,
        });
      }
    } else if (r.kind === 'textbook') {
      onNavigate({ name: 'textbooks', title: 'My Textbooks', initialId: r.id });
    } else if (r.kind === 'story') {
      onNavigate({ name: 'library', title: 'Library', initialId: r.id });
    } else if (r.kind === 'flashcard') {
      onNavigate({ name: 'study', title: 'Study Tools' });
    } else if (r.kind === 'curriculum') {
      onNavigate({ name: 'ai', title: 'Novi AI', initialPrompt: r.title });
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-8">
      <div className="slate-card flex items-center gap-3 px-4 py-2.5">
        <SearchIcon className="h-5 w-5 text-[var(--or)]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search notebooks, handwritten notes, textbooks, library PDFs, flashcards, and formulas..."
          className="min-h-[44px] flex-1 bg-transparent text-base text-[var(--ink)] placeholder:text-[var(--mute)] focus:outline-none"
          autoFocus
        />
      </div>

      {results.length === 0 ? (
        <div className="slate-card p-10 text-center text-[var(--mute)]">
          No offline matches found for &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="space-y-2.5">
          {results.map((r) => (
            <button
              key={`${r.kind}-${r.id}`}
              type="button"
              onClick={() => openResult(r)}
              className="slate-card flex w-full items-start gap-3.5 p-4 text-left transition hover:-translate-y-0.5"
            >
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card2)] text-[var(--or)]">
                {r.kind === 'notebook' && <NotebookPen className="h-5 w-5" />}
                {r.kind === 'textbook' && <BookOpen className="h-5 w-5" />}
                {r.kind === 'story' && <BookText className="h-5 w-5" />}
                {r.kind === 'flashcard' && <SearchIcon className="h-5 w-5" />}
                {r.kind === 'curriculum' && <Bot className="h-5 w-5" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-base font-semibold text-[var(--ink)]">{r.title}</div>
                <div className="text-xs text-[var(--mute)]">{r.subtitle}</div>
                {r.snippet && (
                  <p className="mt-1 line-clamp-2 text-sm text-[var(--mute)]">{r.snippet}</p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
