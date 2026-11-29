import React from 'react';
import { BookOpen, BookText, Bot, Clock, Code2, Search, Settings as SettingsIcon } from 'lucide-react';
import type { AppSettings, RouteEntry, Subject } from '../types';

interface HomeScreenProps {
  settings: AppSettings;
  counts: { pages: number; books: number; cards: number };
  onNavigate: (route: RouteEntry) => void;
}

function handleCardPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ settings, onNavigate }) => {
  const subjects: Subject[] = settings.subjects || [];

  const studyItems: Array<{
    key: string;
    tileClass: string;
    label: string;
    icon: React.ReactNode;
    route: RouteEntry;
  }> = [
    {
      key: 'ai',
      tileClass: 'slate-t1',
      label: 'Novi AI',
      icon: <Bot className="h-[34px] w-[34px]" />,
      route: { name: 'ai', title: 'Novi AI' },
    },
    {
      key: 'textbooks',
      tileClass: 'slate-t2',
      label: 'My Textbooks',
      icon: <BookOpen className="h-[28px] w-[28px]" />,
      route: { name: 'textbooks', title: 'My Textbooks' },
    },
    {
      key: 'library',
      tileClass: 'slate-t3',
      label: 'Library',
      icon: <BookText className="h-[28px] w-[28px]" />,
      route: { name: 'library', title: 'Library' },
    },
    {
      key: 'python',
      tileClass: 'slate-t4',
      label: 'Python Lab',
      icon: <Code2 className="h-[28px] w-[28px]" />,
      route: { name: 'python', title: 'Python Lab' },
    },
    {
      key: 'search',
      tileClass: 'slate-t5',
      label: 'Search',
      icon: <Search className="h-[28px] w-[28px]" />,
      route: { name: 'search', title: 'Search' },
    },
    {
      key: 'study',
      tileClass: 'slate-t6',
      label: 'Study Tools',
      icon: <Clock className="h-[28px] w-[28px]" />,
      route: { name: 'study', title: 'Study Tools' },
    },
    {
      key: 'settings',
      tileClass: 'slate-t7',
      label: 'Settings',
      icon: <SettingsIcon className="h-[28px] w-[28px]" />,
      route: { name: 'settings', title: 'Settings' },
    },
  ];

  const subjectCountStr = String(subjects.length).padStart(2, '0');
  const studyCountStr = String(studyItems.length).padStart(2, '0');

  return (
    <div className="mx-auto flex max-w-[1152px] flex-col gap-[52px]">
      {/* My Notebooks */}
      <section>
        <h2 className="slate-section-heading">
          <span>My Notebooks</span>
          <span className="slate-count-tag tabular-nums">{subjectCountStr}</span>
        </h2>

        <div className="slate-nb-grid">
          {subjects.map((s, idx) => {
            const numLabel = String(idx + 1).padStart(2, '0');
            const shouldSpan2 =
              idx === 0 ||
              (subjects.length === 6 && idx === 5) ||
              (subjects.length > 6 && idx === subjects.length - 1 && subjects.length % 4 === 2);

            return (
              <button
                key={s.id}
                type="button"
                onPointerMove={handleCardPointerMove}
                onClick={() =>
                  onNavigate({
                    name: 'notebook',
                    title: `${s.name} Notebook`,
                    subject: s,
                  })
                }
                style={{ animationDelay: `${Math.min(idx, 8) * 50}ms` }}
                className={`slate-book ${shouldSpan2 ? 'slate-span-2' : ''}`}
              >
                <span className="slate-book-no" aria-hidden="true">
                  {numLabel}
                </span>
                <span className="slate-book-emoji" aria-hidden="true">
                  {s.icon}
                </span>
                <span className="slate-book-name">{s.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Study */}
      <section>
        <h2 className="slate-section-heading">
          <span>Study</span>
          <span className="slate-count-tag tabular-nums">{studyCountStr}</span>
        </h2>

        <div className="slate-st-grid">
          {studyItems.map((item, idx) => (
            <button
              key={item.key}
              type="button"
              onPointerMove={handleCardPointerMove}
              onClick={() => onNavigate(item.route)}
              style={{ animationDelay: `${idx * 50}ms` }}
              className={`slate-tile ${item.tileClass}`}
            >
              <span className="slate-badge">{item.icon}</span>
              <span className="slate-tile-label">{item.label}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
