import React, { useEffect, useRef, useState } from 'react';
import { pdfjsLib, type PDFDocumentProxy } from '../pdf/pdfjs';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  FileUp,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppSettings, BlobRecord, BookItem, RouteEntry, Stroke } from '../types';
import { dbAll, dbDel, dbGet, dbPut, fmtBytes, guessSubjectIdFromTitle, uid } from '../db/studyDb';
import { ConfirmModal } from '../components/PinModal';
import { AnnotatablePdfCanvas } from '../components/AnnotatablePdfCanvas';

interface TextbooksScreenProps {
  settings: AppSettings;
  initialBookId?: string;
  initialPage?: number;
  onToggleFingerDraw?: () => void;
  onNavigate: (route: RouteEntry) => void;
  onToast: (msg: string) => void;
  onDataChange: () => void;
}

export const TextbooksScreen: React.FC<TextbooksScreenProps> = ({
  settings,
  initialBookId,
  initialPage,
  onToggleFingerDraw,
  onNavigate,
  onToast,
  onDataChange,
}) => {
  const [books, setBooks] = useState<BookItem[]>([]);
  const [activeBook, setActiveBook] = useState<BookItem | null>(null);
  const activeBookRef = useRef<BookItem | null>(null);
  activeBookRef.current = activeBook;
  const [textContent, setTextContent] = useState<string>('');
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.3);
  const [importing, setImporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<BookItem | null>(null);
  const [showBookmarks, setShowBookmarks] = useState(false);
  const [jumpInput, setJumpInput] = useState('');
  const [editingBookmarkLabel, setEditingBookmarkLabel] = useState<number | null>(null);
  const [bookmarkLabelDraft, setBookmarkLabelDraft] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadBooks = async () => {
    const all = await dbAll<BookItem>('books');
    const textbooks = all
      .filter((b) => b.kind === 'textbook')
      .sort((a, b) => b.addedAt - a.addedAt);
    setBooks(textbooks);
    return textbooks;
  };

  useEffect(() => {
    loadBooks().then((list) => {
      if (initialBookId) {
        const found = list.find((b) => b.id === initialBookId);
        if (found) openBook(found, initialPage);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBookId, initialPage]);

  const openBook = async (book: BookItem, jumpToPage?: number) => {
    setPdfDoc(null);
    setTextContent('');
    setActiveBook(book);
    const blobRec = await dbGet<BlobRecord>('blobs', book.id);
    if (!blobRec) {
      onToast('Book file data missing');
      return;
    }

    if (book.format === 'pdf' && blobRec.data instanceof ArrayBuffer) {
      try {
        const loadingTask = pdfjsLib.getDocument({ data: blobRec.data.slice(0) });
        const doc = await loadingTask.promise;
        setPdfDoc(doc);
        const target = jumpToPage || book.lastPage || 1;
        setPageNum(Math.min(Math.max(1, target), doc.numPages));
      } catch (err) {
        onToast('Could not open PDF: ' + (err instanceof Error ? err.message : 'Unknown error'));
      }
    } else {
      setTextContent(typeof blobRec.data === 'string' ? blobRec.data : '');
      setPageNum(1);
    }
  };

  const changePage = async (nextPage: number) => {
    setPageNum(nextPage);
    const current = activeBookRef.current;
    if (!current || !pdfDoc) return;
    const updated: BookItem = { ...current, lastPage: nextPage, totalPages: pdfDoc.numPages };
    activeBookRef.current = updated;
    setActiveBook(updated);
    await dbPut('books', updated);
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  };

  const handleSaveAnnotations = async (nextStrokes: Stroke[]) => {
    const current = activeBookRef.current;
    if (!current) return;
    const nextAnnotations = {
      ...(current.annotations || {}),
    };
    if (nextStrokes.length === 0) {
      delete nextAnnotations[pageNum];
    } else {
      nextAnnotations[pageNum] = nextStrokes;
    }
    const updated: BookItem = { ...current, annotations: nextAnnotations };
    activeBookRef.current = updated;
    setActiveBook(updated);
    await dbPut('books', updated);
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
      const id = uid();
      const title = file.name.replace(/\.(pdf|txt|md)$/i, '');
      const guessedSubject = guessSubjectIdFromTitle(title, settings.subjects);

      if (isPdf) {
        const buffer = await file.arrayBuffer();
        const doc = await pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
        // Extract text per page (up to 250 pages) so Novi AI can answer & cite exact page numbers
        const pageTexts: string[] = [];
        const maxExtract = Math.min(doc.numPages, 250);
        for (let p = 1; p <= maxExtract; p++) {
          const pg = await doc.getPage(p);
          const tc = await pg.getTextContent();
          const pageStr = tc.items
            .map((it) => ('str' in it ? it.str : ''))
            .join(' ');
          pageTexts.push(pageStr);
        }
        const book: BookItem = {
          id,
          kind: 'textbook',
          subjectId: guessedSubject,
          title,
          format: 'pdf',
          totalPages: doc.numPages,
          lastPage: 1,
          size: file.size,
          addedAt: Date.now(),
          pageTexts,
          extractedText: pageTexts.join('\n').slice(0, 300000),
          bookmarks: [],
        };
        await dbPut('books', book);
        await dbPut('blobs', { id, data: buffer, mimeType: 'application/pdf' } as BlobRecord);
        setBooks((prev) => [book, ...prev]);
        onToast(`Imported PDF (${doc.numPages} pages indexed for Novi AI)`);
      } else {
        const text = await file.text();
        const book: BookItem = {
          id,
          kind: 'textbook',
          subjectId: guessedSubject,
          title,
          format: 'txt',
          totalPages: 1,
          lastPage: 1,
          size: file.size,
          addedAt: Date.now(),
          pageTexts: [text],
          extractedText: text.slice(0, 300000),
        };
        await dbPut('books', book);
        await dbPut('blobs', { id, data: text, mimeType: 'text/plain' } as BlobRecord);
        setBooks((prev) => [book, ...prev]);
        onToast('Imported text study guide');
      }
      onDataChange();
    } catch (err) {
      onToast('Import failed: ' + (err instanceof Error ? err.message : 'Error'));
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const toggleBookmark = async (targetPage = pageNum) => {
    const currentBook = activeBookRef.current;
    if (!currentBook) return;
    const current = currentBook.bookmarks || [];
    const removing = current.includes(targetPage);
    const next = removing
      ? current.filter((p) => p !== targetPage)
      : [...current, targetPage].sort((a, b) => a - b);
    const nextNotes = { ...(currentBook.bookmarkNotes || {}) };
    if (removing) {
      delete nextNotes[targetPage];
    }
    const updated: BookItem = {
      ...currentBook,
      bookmarks: next,
      bookmarkNotes: nextNotes,
    };
    activeBookRef.current = updated;
    setActiveBook(updated);
    await dbPut('books', updated);
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    onToast(removing ? `Removed bookmark on page ${targetPage}` : `Bookmarked page ${targetPage}`);
  };

  const saveBookmarkLabel = async (targetPage: number, label: string) => {
    const currentBook = activeBookRef.current;
    if (!currentBook) return;
    const nextNotes = { ...(currentBook.bookmarkNotes || {}) };
    const clean = label.trim();
    if (clean) {
      nextNotes[targetPage] = clean;
    } else {
      delete nextNotes[targetPage];
    }
    const updated: BookItem = { ...currentBook, bookmarkNotes: nextNotes };
    activeBookRef.current = updated;
    setActiveBook(updated);
    await dbPut('books', updated);
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    setEditingBookmarkLabel(null);
    onToast('Saved bookmark label');
  };

  const handleDelete = async (b: BookItem) => {
    await dbDel('books', b.id);
    await dbDel('blobs', b.id);
    setBooks((prev) => prev.filter((item) => item.id !== b.id));
    if (activeBook?.id === b.id) {
      setActiveBook(null);
      setPdfDoc(null);
    }
    setConfirmDelete(null);
    onDataChange();
    onToast('Removed textbook');
  };

  if (activeBook) {
    const savedBookmarks = activeBook.bookmarks || [];
    const isBookmarked = savedBookmarks.includes(pageNum);
    return (
      <div className="mx-auto max-w-5xl space-y-3 pb-8">
        <div className="slate-card flex flex-wrap items-center justify-between gap-2 p-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveBook(null);
                setPdfDoc(null);
                setShowBookmarks(false);
              }}
              className="slate-btn flex min-h-[44px] items-center gap-1 rounded-xl px-3.5 text-sm font-medium whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="h-4 w-4" />
              All Books
            </button>
            <h2 className="max-w-[240px] truncate text-base font-semibold text-[var(--ink)] sm:max-w-md">
              {activeBook.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {pdfDoc && (
              <>
                <button
                  type="button"
                  onClick={() => changePage(Math.max(1, pageNum - 1))}
                  disabled={pageNum <= 1}
                  className="slate-btn flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl disabled:opacity-40"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <span className="px-2 text-sm font-medium text-[var(--ink)] tabular-nums">
                  {pageNum} / {pdfDoc.numPages}
                </span>
                <button
                  type="button"
                  onClick={() => changePage(Math.min(pdfDoc.numPages, pageNum + 1))}
                  disabled={pageNum >= pdfDoc.numPages}
                  className="slate-btn flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl disabled:opacity-40"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setScale((s) => Math.max(0.55, +(s - 0.2).toFixed(2)))}
                  aria-label="Zoom out"
                  className="slate-btn flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setScale(1.2)}
                  className="min-h-[44px] px-2 text-xs font-medium text-[var(--ink)] tabular-nums"
                  title="Reset zoom"
                >
                  {Math.round(scale * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setScale((s) => Math.min(3.0, +(s + 0.2).toFixed(2)))}
                  aria-label="Zoom in"
                  className="slate-btn flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleBookmark(pageNum)}
                  className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-sm font-medium whitespace-nowrap shrink-0 transition ${
                    isBookmarked ? 'slate-btn-or' : 'slate-btn'
                  }`}
                  title={isBookmarked ? 'Remove bookmark on this page' : 'Bookmark this page'}
                >
                  {isBookmarked ? (
                    <BookmarkCheck className="h-4 w-4" />
                  ) : (
                    <Bookmark className="h-4 w-4" />
                  )}
                  {isBookmarked ? 'Saved' : 'Save Page'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBookmarks((v) => !v)}
                  className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-sm font-medium whitespace-nowrap shrink-0 transition tabular-nums ${
                    showBookmarks ? 'slate-btn-inv' : 'slate-btn'
                  }`}
                  title="Open saved bookmarks and page jumper"
                >
                  Bookmarks ({savedBookmarks.length})
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() =>
                onNavigate({
                  name: 'ai',
                  title: 'Novi AI',
                  initialPrompt: activeBook.title,
                  subject: settings.subjects.find((s) => s.id === activeBook.subjectId),
                })
              }
              className="slate-btn-inv flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium whitespace-nowrap shrink-0"
            >
              <Bot className="h-4 w-4 text-[var(--or)]" />
              Novi AI
            </button>
          </div>
        </div>

        {/* Bookmarks & Page Jump Panel */}
        {pdfDoc && showBookmarks && (
          <div className="slate-card space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  Saved Bookmarks &amp; Quick Jump
                </h3>
                <p className="text-xs text-[var(--mute)]">
                  Last read page {activeBook.lastPage} · Saved locally to this device
                </p>
              </div>
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const parsed = parseInt(jumpInput, 10);
                  if (!Number.isFinite(parsed) || parsed < 1 || parsed > pdfDoc.numPages) {
                    onToast(`Enter a page between 1 and ${pdfDoc.numPages}`);
                    return;
                  }
                  changePage(parsed);
                  setJumpInput('');
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="number"
                  min={1}
                  max={pdfDoc.numPages}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  placeholder={`Page (1–${pdfDoc.numPages})`}
                  className="slate-input min-h-[40px] w-32 px-3 text-sm tabular-nums"
                />
                <button
                  type="submit"
                  className="slate-btn-or min-h-[40px] rounded-xl px-3.5 text-sm font-medium"
                >
                  Go
                </button>
              </form>
            </div>

            {savedBookmarks.length === 0 ? (
              <p className="slate-subcard border-dashed px-3.5 py-3 text-xs text-[var(--mute)]">
                No bookmarks saved yet. Tap <strong>Save Page</strong> on any page to mark your spot.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {savedBookmarks.map((bp) => {
                  const note = activeBook.bookmarkNotes?.[bp];
                  const isCurrent = bp === pageNum;
                  const isEditing = editingBookmarkLabel === bp;
                  return (
                    <div
                      key={bp}
                      className={`slate-subcard flex flex-col justify-between gap-2 p-2.5 ${
                        isCurrent ? 'border-[var(--or)] bg-[var(--or-soft)]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => changePage(bp)}
                          className="flex min-h-[36px] flex-1 items-center gap-2 text-left text-sm font-semibold text-[var(--ink)] tabular-nums"
                        >
                          <Bookmark className="h-4 w-4 shrink-0 text-[var(--or)]" />
                          <span className="truncate">
                            Page {bp}
                            {note ? ` · ${note}` : ''}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBookmarkLabel(isEditing ? null : bp);
                            setBookmarkLabelDraft(note || '');
                          }}
                          className="slate-btn min-h-[34px] rounded-lg px-2 text-xs font-medium"
                        >
                          {isEditing ? 'Cancel' : note ? 'Edit' : 'Label'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove bookmark page ${bp}`}
                          onClick={() => toggleBookmark(bp)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--danger-bg)] text-[var(--danger)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {isEditing && (
                        <form
                          onSubmit={(ev) => {
                            ev.preventDefault();
                            saveBookmarkLabel(bp, bookmarkLabelDraft);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={bookmarkLabelDraft}
                            onChange={(e) => setBookmarkLabelDraft(e.target.value)}
                            placeholder="e.g. Ch 4 Theorems"
                            className="slate-input min-h-[36px] flex-1 px-2.5 text-xs"
                          />
                          <button
                            type="submit"
                            className="slate-btn-inv min-h-[36px] rounded-lg px-2.5 text-xs font-medium"
                          >
                            Save
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {pdfDoc ? (
          <div className="slate-card p-3">
            <AnnotatablePdfCanvas
              pdfDoc={pdfDoc}
              pageNum={pageNum}
              scale={scale}
              strokes={activeBook.annotations?.[pageNum] || []}
              fingerDraw={!!settings.fingerDraw}
              onToggleFingerDraw={onToggleFingerDraw}
              onChangeScale={setScale}
              onChangeStrokes={handleSaveAnnotations}
              onToast={onToast}
            />
          </div>
        ) : (
          <div className="slate-card p-6">
            <pre className="whitespace-pre-wrap font-sans text-base leading-relaxed text-[var(--ink)]">
              {textContent}
            </pre>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-8">
      <div className="slate-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-serif-display text-2xl italic tracking-tight text-[var(--ink)]">
            Offline Textbooks
          </h2>
          <p className="text-sm text-[var(--mute)]">
            Import PDF or text study files once. Everything stays stored locally inside this device.
          </p>
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className="slate-btn-or flex min-h-[46px] items-center gap-2 rounded-xl px-4 text-base font-medium whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <FileUp className="h-5 w-5" />
            {importing ? 'Importing...' : 'Import PDF / Guide'}
          </button>
        </div>
      </div>

      {books.length === 0 ? (
        <div className="slate-card p-12 text-center text-[var(--mute)]">
          No textbooks yet. Tap &ldquo;Import PDF / Guide&rdquo; to add a local PDF file.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {books.map((book) => (
            <div
              key={book.id}
              className="slate-card flex flex-col justify-between gap-3 p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => openBook(book)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--inv)] text-[var(--invt)]">
                    <BookOpen className="h-6 w-6 text-[var(--or)]" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-base font-semibold text-[var(--ink)]">{book.title}</div>
                    <div className="mt-0.5 text-xs text-[var(--mute)] tabular-nums">
                      {book.format.toUpperCase()} · {book.totalPages}{' '}
                      {book.totalPages === 1 ? 'page' : 'pages'} · Page {book.lastPage} ·{' '}
                      {fmtBytes(book.size)}
                      {book.bookmarks && book.bookmarks.length > 0
                        ? ` · ${book.bookmarks.length} ${book.bookmarks.length === 1 ? 'bookmark' : 'bookmarks'}`
                        : ''}
                      {book.annotations && Object.keys(book.annotations).length > 0
                        ? ` · ${Object.keys(book.annotations).length} marked`
                        : ''}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${book.title}`}
                  onClick={() => setConfirmDelete(book)}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--danger-bg)] text-[var(--danger)]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {book.bookmarks && book.bookmarks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-[var(--mute)]">Bookmarks:</span>
                  {book.bookmarks.slice(0, 5).map((bp) => (
                    <button
                      key={bp}
                      type="button"
                      onClick={() => openBook(book, bp)}
                      className="min-h-[32px] rounded-lg border border-[var(--or)]/40 bg-[var(--or-soft)] px-2.5 text-xs font-medium text-[var(--ink)] tabular-nums"
                      title={book.bookmarkNotes?.[bp] || `Jump to page ${bp}`}
                    >
                      p.{bp}
                      {book.bookmarkNotes?.[bp] ? ` (${book.bookmarkNotes[bp]})` : ''}
                    </button>
                  ))}
                  {book.bookmarks.length > 5 && (
                    <span className="text-xs text-[var(--mute)]">+{book.bookmarks.length - 5} more</span>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5">
                <label className="text-xs font-medium text-[var(--mute)]">Subject Tag:</label>
                <select
                  aria-label={`Subject for ${book.title}`}
                  value={book.subjectId || ''}
                  onChange={async (e) => {
                    const updated: BookItem = {
                      ...book,
                      subjectId: e.target.value || undefined,
                    };
                    await dbPut('books', updated);
                    setBooks((prev) => prev.map((b) => (b.id === book.id ? updated : b)));
                    onToast('Updated textbook subject');
                  }}
                  className="slate-input min-h-[38px] px-2.5 text-xs font-medium"
                >
                  <option value="">General / Unassigned</option>
                  {settings.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.icon} {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmDelete && (
        <ConfirmModal
          message={`Remove "${confirmDelete.title}" from offline storage?`}
          confirmLabel="Remove"
          onConfirm={() => handleDelete(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
};
