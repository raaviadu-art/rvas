import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Home } from 'lucide-react';
import type { AppSettings, BookItem, Flashcard, NotebookPage, RouteEntry } from './types';
import {
  dbAll,
  DEFAULT_SUBJECTS,
  isUsingMemoryFallback,
  loadSettings,
  openStudyDB,
  requestPersistStorage,
  saveSettings,
  seedStarterContentIfNeeded,
} from './db/studyDb';
import { HomeScreen } from './screens/HomeScreen';
import { NotebookScreen } from './screens/NotebookScreen';
import { TextbooksScreen } from './screens/TextbooksScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { AiTutorScreen } from './screens/AiTutorScreen';
import { SearchScreen } from './screens/SearchScreen';
import { StudyToolsScreen } from './screens/StudyToolsScreen';
import { PythonScreen } from './screens/PythonScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { PWAInstallButton } from './components/PWAInstallButton';

const HOME_ROUTE: RouteEntry = { name: 'home', title: 'Slate' };

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>({
    subjects: DEFAULT_SUBJECTS,
    keepAwake: false,
    fingerDraw: false,
    defaultPaper: 'ruled',
  });
  const [counts, setCounts] = useState({ pages: 0, books: 0, cards: 0 });
  const [stack, setStack] = useState<RouteEntry[]>([]);
  const [current, setCurrent] = useState<RouteEntry>(HOME_ROUTE);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2400);
  }, []);

  const refreshCounts = useCallback(async () => {
    try {
      const [pages, books, cards] = await Promise.all([
        dbAll<NotebookPage>('pages'),
        dbAll<BookItem>('books'),
        dbAll<Flashcard>('flashcards'),
      ]);
      setCounts({ pages: pages.length, books: books.length, cards: cards.length });
    } catch {
      // Ignore count errors
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        try {
          await openStudyDB();
        } catch {
          // Falls back to in-memory storage when browser blocks cookies/site data
        }
        await seedStarterContentIfNeeded();
        const loaded = await loadSettings();
        if (!isUsingMemoryFallback()) {
          requestPersistStorage();
        }
        if (!mounted) return;
        setSettings(loaded);
        await refreshCounts();
        setReady(true);
        if (isUsingMemoryFallback()) {
          showToast('Browser blocked site storage/cookies — running in temporary session mode');
        }
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : 'Storage failed to start');
      }
    })();

    // Kiosk guard: keep navigation strictly inside the app
    const linkGuard = (e: MouseEvent) => {
      let el = e.target as HTMLElement | null;
      while (el && el.tagName !== 'A') el = el.parentElement;
      if (el) {
        const href = el.getAttribute('href');
        if (href && !href.startsWith('#') && !href.startsWith('blob:') && !href.startsWith('data:')) {
          e.preventDefault();
        }
      }
    };
    document.addEventListener('click', linkGuard, true);

    return () => {
      mounted = false;
      document.removeEventListener('click', linkGuard, true);
    };
  }, [refreshCounts]);

  // Wake Lock management when keepAwake setting is enabled
  useEffect(() => {
    let active = true;
    const manageWakeLock = async () => {
      if (!('wakeLock' in navigator)) return;
      if (settings.keepAwake) {
        try {
          if (!wakeLockRef.current && active) {
            wakeLockRef.current = await navigator.wakeLock.request('screen');
          }
        } catch {
          // Device denied wake lock
        }
      } else if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // Ignore
        }
        wakeLockRef.current = null;
      }
    };
    manageWakeLock();
    return () => {
      active = false;
    };
  }, [settings.keepAwake]);

  const navigate = useCallback((next: RouteEntry) => {
    setStack((prev) => [...prev, current]);
    setCurrent(next);
    if (screenRef.current) screenRef.current.scrollTop = 0;
  }, [current]);

  const goBack = useCallback(() => {
    setStack((prev) => {
      if (prev.length === 0) {
        setCurrent(HOME_ROUTE);
        return [];
      }
      const next = prev[prev.length - 1];
      setCurrent(next);
      return prev.slice(0, -1);
    });
    if (screenRef.current) screenRef.current.scrollTop = 0;
  }, []);

  const goHome = useCallback(() => {
    setStack([]);
    setCurrent(HOME_ROUTE);
    if (screenRef.current) screenRef.current.scrollTop = 0;
  }, []);

  useEffect(() => {
    const win = window as Window & { __studyAppGoBack?: () => boolean };
    win.__studyAppGoBack = () => {
      if (stack.length > 0) {
        goBack();
        return true;
      }
      return false;
    };
    return () => {
      delete win.__studyAppGoBack;
    };
  }, [stack.length, goBack]);

  const handleSaveSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const handleToggleFingerDraw = async () => {
    const next = { ...settings, fingerDraw: !settings.fingerDraw };
    await handleSaveSettings(next);
    showToast(next.fingerDraw ? 'Finger drawing enabled' : 'Stylus-only palm rejection enabled');
  };

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-lg text-[var(--danger)]">
        Storage failed to start: {error}
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center text-lg font-medium text-[var(--mute)]">
        Opening Slate...
      </div>
    );
  }

  return (
    <div id="app" className="flex h-full flex-col text-[var(--ink)]">
      {/* Frosted Editorial Top Bar matching Slate-mono interface */}
      <header className="slate-header">
        <button
          type="button"
          onClick={goBack}
          style={{ visibility: stack.length > 0 ? 'visible' : 'hidden' }}
          className="slate-pill"
        >
          <ChevronLeft className="h-[18px] w-[18px]" />
          Back
        </button>

        <div className="slate-wordmark truncate text-center">
          {current.title}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={goHome}
            className="slate-pill"
          >
            <Home className="h-[18px] w-[18px]" />
            Home
          </button>
        </div>
      </header>

      {/* Main Scrollable Viewport */}
      <main
        ref={screenRef}
        className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8 pb-[calc(48px+env(safe-area-inset-bottom,0px))]"
      >
        {current.name === 'home' && (
          <HomeScreen settings={settings} counts={counts} onNavigate={navigate} />
        )}

        {current.name === 'notebook' && current.subject && (
          <NotebookScreen
            subject={
              settings.subjects.find((s) => s.id === current.subject!.id) || current.subject
            }
            settings={settings}
            initialPageId={current.initialId}
            onToggleFingerDraw={handleToggleFingerDraw}
            onNavigate={navigate}
            onToast={showToast}
            onDataChange={refreshCounts}
          />
        )}

        {current.name === 'textbooks' && (
          <TextbooksScreen
            settings={settings}
            initialBookId={current.initialId}
            initialPage={current.initialPage}
            onToggleFingerDraw={handleToggleFingerDraw}
            onNavigate={navigate}
            onToast={showToast}
            onDataChange={refreshCounts}
          />
        )}

        {current.name === 'library' && (
          <LibraryScreen
            initialStoryId={current.initialId}
            onToast={showToast}
            onDataChange={refreshCounts}
          />
        )}

        {current.name === 'ai' && (
          <AiTutorScreen
            settings={settings}
            initialSubject={current.subject}
            initialPrompt={current.initialPrompt}
            onToggleFingerDraw={handleToggleFingerDraw}
            onNavigate={navigate}
            onToast={showToast}
            onDataChange={refreshCounts}
          />
        )}

        {current.name === 'search' && (
          <SearchScreen settings={settings} onNavigate={navigate} />
        )}

        {current.name === 'study' && (
          <StudyToolsScreen
            settings={settings}
            onToggleFingerDraw={handleToggleFingerDraw}
            onToast={showToast}
            onDataChange={refreshCounts}
          />
        )}

        {current.name === 'python' && <PythonScreen onToast={showToast} />}

        {current.name === 'settings' && (
          <SettingsScreen
            settings={settings}
            onSaveSettings={handleSaveSettings}
            onCancelGate={goHome}
            onToast={showToast}
            onDataChange={refreshCounts}
          />
        )}
      </main>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 left-1/2 z-50 max-w-[85%] -translate-x-1/2 rounded-full border border-[var(--line)] bg-[var(--inv)] px-5 py-2.5 text-center text-sm font-medium text-[var(--invt)] shadow-lg">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
