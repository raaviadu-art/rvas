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
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BlobRecord, BookItem, Stroke, Subject } from '../types';
import { dbAll, dbGet, dbPut, guessSubjectIdFromTitle, uid } from '../db/studyDb';
import { AnnotatablePdfCanvas, type PdfOverlayTool } from './AnnotatablePdfCanvas';

export interface PdfHistoryHandle {
  undo: () => void;
  clear: () => void;
  canUndo: boolean;
}

interface InlineTextbookPaneProps {
  subject: Subject;
  subjects: Subject[];
  fingerDraw: boolean;
  externalTool: PdfOverlayTool;
  externalColor: string;
  externalWidth: number;
  onInteract: () => void;
  onRegisterActions?: (handle: PdfHistoryHandle) => void;
  onClose: () => void;
  onAskAi: (bookTitle: string, pageNumber: number) => void;
  onToast: (msg: string) => void;
  onDataChange: () => void;
}

export const InlineTextbookPane: React.FC<InlineTextbookPaneProps> = ({
  subject,
  subjects,
  fingerDraw,
  externalTool,
  externalColor,
  externalWidth,
  onInteract,
  onRegisterActions,
  onClose,
  onAskAi,
  onToast,
  onDataChange,
}) => {
  const [books, setBooks] = useState<BookItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [textBody, setTextBody] = useState<string>('');
  const [pageNum, setPageNum] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.05);
  const [textZoom, setTextZoom] = useState<number>(1);
  const [importing, setImporting] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadList = async (preferId?: string) => {
    const all = await dbAll<BookItem>('books');
    const textbooks = all
      .filter((b) => b.kind === 'textbook')
      .sort((a, b) => {
        const aMatch = a.subjectId === subject.id ? 1 : 0;
        const bMatch = b.subjectId === subject.id ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return b.addedAt - a.addedAt;
      });
    setBooks(textbooks);

    if (preferId && textbooks.some((b) => b.id === preferId)) {
      setSelectedId(preferId);
    } else if (textbooks.length > 0 && !textbooks.some((b) => b.id === selectedId)) {
      setSelectedId(textbooks[0].id);
    }
  };

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject.id]);

  const activeBook = books.find((b) => b.id === selectedId) || null;
  const activeBookRef = useRef<BookItem | null>(null);
  activeBookRef.current = activeBook;

  useEffect(() => {
    if (!activeBook) {
      setPdfDoc(null);
      setTextBody('');
      return;
    }
    let cancelled = false;
    (async () => {
      const rec = await dbGet<BlobRecord>('blobs', activeBook.id);
      if (cancelled || !rec) return;
      if (activeBook.format === 'pdf' && rec.data instanceof ArrayBuffer) {
        try {
          const doc = await pdfjsLib.getDocument({ data: rec.data.slice(0) }).promise;
          if (cancelled) return;
          setPdfDoc(doc);
          setTextBody('');
          setPageNum(Math.min(Math.max(1, activeBook.lastPage || 1), doc.numPages));
        } catch {
          onToast('Could not render PDF in side pane');
        }
      } else {
        setPdfDoc(null);
        setTextBody(typeof rec.data === 'string' ? rec.data : activeBook.extractedText || '');
        setPageNum(1);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBook?.id]);

  const updateBookPage = async (nextPage: number) => {
    setPageNum(nextPage);
    const current = activeBookRef.current;
    if (!current) return;
    const updated: BookItem = { ...current, lastPage: nextPage };
    activeBookRef.current = updated;
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    await dbPut('books', updated);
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
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    await dbPut('books', updated);
  };

  const toggleBookmark = async (targetPage = pageNum) => {
    const current = activeBookRef.current;
    if (!current) return;
    const existing = current.bookmarks || [];
    const removing = existing.includes(targetPage);
    const next = removing
      ? existing.filter((p) => p !== targetPage)
      : [...existing, targetPage].sort((a, b) => a - b);
    const nextNotes = { ...(current.bookmarkNotes || {}) };
    if (removing) delete nextNotes[targetPage];
    const updated: BookItem = { ...current, bookmarks: next, bookmarkNotes: nextNotes };
    activeBookRef.current = updated;
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    await dbPut('books', updated);
    onToast(removing ? `Removed bookmark p.${targetPage}` : `Bookmarked p.${targetPage}`);
  };

  const currentAnnotations = activeBook?.annotations?.[pageNum] || [];

  useEffect(() => {
    onRegisterActions?.({
      undo: () => {
        if (currentAnnotations.length === 0) return;
        handleSaveAnnotations(currentAnnotations.slice(0, -1));
      },
      clear: () => {
        if (currentAnnotations.length === 0) return;
        handleSaveAnnotations([]);
        onToast('Cleared highlights on this textbook page');
      },
      canUndo: currentAnnotations.length > 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBook?.id, pageNum, currentAnnotations.length]);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
      const id = uid();
      const title = file.name.replace(/\.(pdf|txt|md)$/i, '');
      const autoSubj = guessSubjectIdFromTitle(title, subjects) || subject.id;

      if (isPdf) {
        const buffer = await file.arrayBuffer();
        const doc = await pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
        const pageTexts: string[] = [];
        const maxExtract = Math.min(doc.numPages, 250);
        for (let p = 1; p <= maxExtract; p++) {
          const pg = await doc.getPage(p);
          const tc = await pg.getTextContent();
          const str = tc.items.map((it) => ('str' in it ? it.str : '')).join(' ');
          pageTexts.push(str);
        }
        const book: BookItem = {
          id,
          kind: 'textbook',
          subjectId: autoSubj,
          title,
          format: 'pdf',
          totalPages: doc.numPages,
          lastPage: 1,
          size: file.size,
          addedAt: Date.now(),
          pageTexts,
          extractedText: pageTexts.join('\n').slice(0, 300000),
          bookmarks: [],
          annotations: {},
        };
        await dbPut('books', book);
        await dbPut('blobs', { id, data: buffer, mimeType: 'application/pdf' } as BlobRecord);
        await loadList(id);
        onDataChange();
        onToast(`Imported ${title} (${doc.numPages} pages)`);
      } else {
        const text = await file.text();
        const book: BookItem = {
          id,
          kind: 'textbook',
          subjectId: autoSubj,
          title,
          format: 'txt',
          totalPages: 1,
          lastPage: 1,
          size: file.size,
          addedAt: Date.now(),
          pageTexts: [text],
          extractedText: text.slice(0, 300000),
          annotations: {},
        };
        await dbPut('books', book);
        await dbPut('blobs', { id, data: text, mimeType: 'text/plain' } as BlobRecord);
        await loadList(id);
        onDataChange();
        onToast(`Imported ${title}`);
      }
    } catch {
      onToast('Could not import textbook');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-[#cfd8dd] bg-white p-2.5">
      {/* Compact Textbook Selector & Close */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <BookOpen className="h-4 w-4 shrink-0 text-[#1d6f6f]" />
          <select
            aria-label="Select textbook for dual view"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="min-h-[40px] min-w-0 flex-1 truncate rounded-xl border border-[#cfd8dd] bg-[#f8fafb] px-2 text-xs font-medium text-[#1d2b3a]"
          >
            {books.length === 0 ? (
              <option value="">No textbooks imported yet</option>
            ) : (
              books.map((b) => {
                const subj = subjects.find((s) => s.id === b.subjectId);
                return (
                  <option key={b.id} value={b.id}>
                    {subj ? `${subj.name}: ` : ''}
                    {b.title}
                  </option>
                );
              })
            )}
          </select>
        </div>

        <div className="flex items-center gap-1">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain"
            onChange={handleImport}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[#1d6f6f] px-2.5 text-xs font-medium text-white"
            title="Import PDF or study guide"
          >
            <FileUp className="h-3.5 w-3.5" />
            {importing ? '...' : 'Import'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close side textbook"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[#eef2f5] text-[#1d2b3a]"
            title="Hide textbook pane"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Slim Page & Zoom Strip (Stylus tools live in the unified top bar!) */}
      {activeBook && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-[#f4f7f9] px-2 py-1">
          {pdfDoc ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => updateBookPage(Math.max(1, pageNum - 1))}
                disabled={pageNum <= 1}
                aria-label="Previous page"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-white text-[#1d2b3a] shadow-xs disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-1.5 text-xs font-medium text-[#1d2b3a] tabular-nums">
                {pageNum}/{pdfDoc.numPages}
              </span>
              <button
                type="button"
                onClick={() => updateBookPage(Math.min(pdfDoc.numPages, pageNum + 1))}
                disabled={pageNum >= pdfDoc.numPages}
                aria-label="Next page"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-white text-[#1d2b3a] shadow-xs disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.55, +(s - 0.15).toFixed(2)))}
                aria-label="Zoom out PDF"
                className="ml-1 flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-white text-[#1d2b3a] shadow-xs"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setScale(1)}
                className="min-h-[36px] px-1 text-xs font-medium text-[#1d2b3a] tabular-nums"
                title="Reset PDF zoom"
              >
                {Math.round(scale * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(3.0, +(s + 0.15).toFixed(2)))}
                aria-label="Zoom in PDF"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-white text-[#1d2b3a] shadow-xs"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => toggleBookmark(pageNum)}
                aria-label="Bookmark PDF page"
                title="Bookmark current page"
                className={`flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg shadow-xs ${
                  (activeBook.bookmarks || []).includes(pageNum)
                    ? 'bg-[#d97706] text-white'
                    : 'bg-white text-[#1d2b3a]'
                }`}
              >
                {(activeBook.bookmarks || []).includes(pageNum) ? (
                  <BookmarkCheck className="h-3.5 w-3.5" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <span className="mr-1 text-xs font-medium text-[#5d6f7c]">Guide</span>
              <button
                type="button"
                onClick={() => setTextZoom((z) => Math.max(0.8, +(z - 0.15).toFixed(2)))}
                aria-label="Zoom out study guide"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-white text-[#1d2b3a] shadow-xs"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTextZoom(1)}
                className="min-h-[36px] px-1 text-xs font-medium text-[#1d2b3a] tabular-nums"
              >
                {Math.round(textZoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setTextZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
                aria-label="Zoom in study guide"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-white text-[#1d2b3a] shadow-xs"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onAskAi(activeBook.title, pageNum)}
            className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[#1f4e79] px-2.5 text-xs font-medium text-white"
          >
            <Bot className="h-3.5 w-3.5" />
            Novi AI
          </button>
        </div>
      )}

      {activeBook && pdfDoc && activeBook.bookmarks && activeBook.bookmarks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 px-1 text-xs">
          <span className="font-medium text-[#5d6f7c]">Bookmarks:</span>
          {activeBook.bookmarks.map((bp) => (
            <button
              key={bp}
              type="button"
              onClick={() => updateBookPage(bp)}
              className={`min-h-[28px] rounded-md px-2 font-medium tabular-nums ${
                bp === pageNum
                  ? 'bg-[#d97706] text-white'
                  : 'border border-[#efd4a4] bg-[#fffbeb] text-[#92400e]'
              }`}
              title={activeBook.bookmarkNotes?.[bp] || `Jump to page ${bp}`}
            >
              p.{bp}
            </button>
          ))}
        </div>
      )}

      {/* PDF or Study Guide Content (Controlled by Unified Stylus Bar) */}
      {!activeBook ? (
        <div className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-dashed border-[#cfd8dd] bg-[#f8fafb] p-6 text-center">
          <p className="text-sm text-[#5d6f7c]">
            No textbook selected for {subject.name}. Tap <strong>Import</strong> above to open a PDF textbook beside your notes.
          </p>
        </div>
      ) : pdfDoc ? (
        <AnnotatablePdfCanvas
          hideToolbar
          pdfDoc={pdfDoc}
          pageNum={pageNum}
          scale={scale}
          strokes={currentAnnotations}
          fingerDraw={fingerDraw}
          externalTool={externalTool}
          externalColor={externalColor}
          externalWidth={externalWidth}
          onInteract={onInteract}
          onChangeScale={setScale}
          onChangeStrokes={handleSaveAnnotations}
          onToast={onToast}
        />
      ) : (
        <div className="max-h-[68vh] overflow-y-auto rounded-xl border border-[#d5dde2] bg-[#fdfefe] p-4">
          <pre
            className="whitespace-pre-wrap font-sans leading-relaxed text-[#1d2b3a]"
            style={{ fontSize: `${Math.round(14 * textZoom)}px` }}
          >
            {textBody}
          </pre>
        </div>
      )}
    </div>
  );
};
