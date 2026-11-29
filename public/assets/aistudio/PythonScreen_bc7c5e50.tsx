import React, { useEffect, useMemo, useRef, useState } from 'react';
import Prism from 'prismjs';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  FileCode2,
  FilePlus2,
  FolderClock,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { PythonScript } from '../types';
import { dbGet, dbPut, uid } from '../db/studyDb';
import { runPythonOffline, type PythonRunResult } from '../utils/offlinePython';
import { getPythonTokenClass, tokenizePython, type PrismNode } from '../utils/prismPython';
import { askPythonTutorOffline, type PythonAiReply } from '../utils/pythonTutorAi';
import { PythonPlotView } from '../components/PythonPlotView';

interface PythonScreenProps {
  onToast: (msg: string) => void;
}

interface StarterTemplate {
  id: string;
  title: string;
  code: string;
  stdin?: string;
}

interface AiChatEntry {
  id: string;
  role: 'child' | 'ai';
  text?: string;
  reply?: PythonAiReply;
}

const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'starter-basics',
    title: 'Loops & Lists',
    code: `# Welcome to Slate Python Lab (100% Offline)
name = "Student"
squares = [n ** 2 for n in range(1, 7)]

print(f"Hello, {name}!")
print("Squares:", squares)

for idx, val in enumerate(squares, 1):
    print(f"{idx}^2 = {val}")`,
  },
  {
    id: 'starter-numpy-stats',
    title: 'NumPy & Stats',
    code: `import numpy as np
import statistics as stats

scores = np.array([78, 85, 92, 85, 96, 88])
curved = scores + 2

print("Original:", scores)
print("Curved (+2):", curved)
print("Mean:", round(np.mean(scores), 2))
print("Median:", stats.median(scores))
print("Most common (mode):", stats.mode([78, 85, 92, 85, 96, 88]))
print("90+ scores:", scores[scores >= 90])`,
  },
  {
    id: 'starter-pandas',
    title: 'Pandas Table',
    code: `import pandas as pd

df = pd.DataFrame({
    "student": ["Aarav", "Riya", "Kabir", "Maya", "Zara"],
    "house": ["Blue", "Red", "Blue", "Red", "Blue"],
    "marks": [88, 94, 79, 91, 85]
})

print("Class Table:")
print(df)

print("\\nBlue House Average & Summary:")
print(df.groupby("house").mean())

print("\\nStudents scoring 88+:")
print(df[df["marks"] >= 88])`,
  },
  {
    id: 'starter-matplotlib',
    title: 'Matplotlib Chart',
    code: `import matplotlib.pyplot as plt

days = ["Mon", "Tue", "Wed", "Thu", "Fri"]
reading_mins = [20, 35, 25, 45, 40]
coding_mins = [15, 25, 30, 35, 50]

plt.bar(days, reading_mins, label="Reading (min)")
plt.plot(days, coding_mins, label="Python (min)")
plt.title("Weekly Study Minutes")
plt.xlabel("Day")
plt.ylabel("Minutes")
plt.grid(True)
plt.legend()
plt.show()`,
  },
  {
    id: 'starter-linreg',
    title: 'Linear Regression ML',
    code: `from sklearn.linear_model import LinearRegression
from sklearn.metrics import r2_score
import matplotlib.pyplot as plt

# Hours studied -> Exam score
hours = [[1], [2], [3], [4], [5], [6]]
marks = [52, 60, 68, 79, 86, 94]

model = LinearRegression()
model.fit(hours, marks)
line = model.predict(hours)

print("Slope:", round(model.coef_[0], 2))
print("R2 Accuracy:", round(r2_score(marks, line), 3))
print("Prediction for 7 hours:", round(model.predict([[7]])[0], 1))

plt.scatter([1, 2, 3, 4, 5, 6], marks, label="Real Scores")
plt.plot([1, 2, 3, 4, 5, 6], line, label="ML Best Line")
plt.title("Exam Score Predictor (Linear Regression)")
plt.xlabel("Study Hours")
plt.ylabel("Score")
plt.grid(True)
plt.legend()
plt.show()`,
  },
  {
    id: 'starter-classifier',
    title: 'Decision Tree & KNN',
    code: `from sklearn.tree import DecisionTreeClassifier
from sklearn.neighbors import KNeighborsClassifier
from sklearn.metrics import accuracy_score

# [sweetness (1-10), crunchiness (1-10)] -> 0=Lemon, 1=Apple
X = [[2, 1], [3, 2], [2, 3], [8, 8], [9, 7], [7, 9]]
y = [0, 0, 0, 1, 1, 1]

tree = DecisionTreeClassifier(max_depth=3)
tree.fit(X, y)

knn = KNeighborsClassifier(n_neighbors=3)
knn.fit(X, y)

test_fruit = [[8, 7], [2, 2]]
print("Tree predictions (0=Lemon, 1=Apple):", tree.predict(test_fruit))
print("KNN predictions:", knn.predict(test_fruit))
print("Tree training accuracy:", accuracy_score(y, tree.predict(X)))`,
  },
  {
    id: 'starter-kmeans',
    title: 'KMeans Clustering',
    code: `from sklearn.cluster import KMeans
import matplotlib.pyplot as plt

points = [[1, 2], [2, 1], [1.5, 2.5], [7, 8], [8, 7], [8.5, 8.5]]
km = KMeans(n_clusters=2)
labels = km.fit_predict(points)

print("Cluster labels:", labels)
print("Cluster centers:", km.cluster_centers_)

xs = [p[0] for p in points]
ys = [p[1] for p in points]
plt.scatter(xs, ys, label="Data Points")
plt.title("KMeans Grouping (2 Clusters)")
plt.xlabel("X")
plt.ylabel("Y")
plt.grid(True)
plt.show()`,
  },
  {
    id: 'starter-input',
    title: 'Interactive Input',
    code: `# Enter lines in the Program Input box below Output
name = input("Your name: ")
num = int(input("Number to double: ") or "7")
print(f"Hi {name}, {num} x 2 = {num * 2}")`,
    stdin: 'Aarav\n12',
  },
];

const QUICK_KEYS: Array<{ label: string; insert: string; cursorBack?: number }> = [
  { label: 'Tab', insert: '    ' },
  { label: ':', insert: ':' },
  { label: '()', insert: '()', cursorBack: 1 },
  { label: '[]', insert: '[]', cursorBack: 1 },
  { label: '{}', insert: '{}', cursorBack: 1 },
  { label: '""', insert: '""', cursorBack: 1 },
  { label: '=', insert: ' = ' },
  { label: '#', insert: '# ' },
  { label: 'print()', insert: 'print()', cursorBack: 1 },
  { label: 'for', insert: 'for i in range():\n    ', cursorBack: 7 },
  { label: 'def', insert: 'def fn():\n    ', cursorBack: 7 },
  { label: 'if', insert: 'if :\n    ', cursorBack: 6 },
];

const KV_SCRIPTS_KEY = 'python_scripts';

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function renderPrismNodes(nodes: PrismNode[], keyPrefix = 't'): React.ReactNode {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (typeof node === 'string') {
      return <React.Fragment key={key}>{node}</React.Fragment>;
    }
    const cls = getPythonTokenClass(node.type);
    const content = node.content;
    if (typeof content === 'string') {
      return (
        <span key={key} className={cls}>
          {content}
        </span>
      );
    }
    if (Array.isArray(content)) {
      return (
        <span key={key} className={cls}>
          {renderPrismNodes(content as PrismNode[], key)}
        </span>
      );
    }
    if (content && typeof content === 'object' && 'type' in content) {
      return (
        <span key={key} className={cls}>
          {renderPrismNodes([content as Prism.Token], key)}
        </span>
      );
    }
    return <React.Fragment key={key}>{String(content)}</React.Fragment>;
  });
}

export const PythonScreen: React.FC<PythonScreenProps> = ({ onToast }) => {
  const [savedScripts, setSavedScripts] = useState<PythonScript[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState(STARTER_TEMPLATES[0].title);
  const [code, setCode] = useState(STARTER_TEMPLATES[0].code);
  const [stdinText, setStdinText] = useState('');
  const [result, setResult] = useState<PythonRunResult | null>(() =>
    runPythonOffline(STARTER_TEMPLATES[0].code, '')
  );
  const [showRecentSidebar, setShowRecentSidebar] = useState(true);
  const [copied, setCopied] = useState(false);
  // Default to 'split' so both Output Console and Offline Python AI are immediately visible!
  const [rightMode, setRightMode] = useState<'split' | 'console' | 'ai'>('split');

  const [aiQuestion, setAiQuestion] = useState('');
  const [aiMessages, setAiMessages] = useState<AiChatEntry[]>([
    {
      id: 'welcome',
      role: 'ai',
      reply: {
        title: 'Offline Python AI Ready',
        answer:
          'Ask any Python question—loops, lists, fixing errors, NumPy, Pandas tables, Matplotlib charts, or Machine Learning models. Runs 100% offline!',
        tips: [
          'Tap any quick doubt chip below or type your question.',
          'Tap "Try in Editor" on my examples to run them instantly.',
        ],
      },
    },
  ]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const aiScrollRef = useRef<HTMLDivElement | null>(null);
  const aiInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let mounted = true;
    dbGet<{ key: string; value: PythonScript[] }>('kv', KV_SCRIPTS_KEY).then((rec) => {
      if (!mounted) return;
      if (rec?.value && Array.isArray(rec.value)) {
        setSavedScripts(rec.value.sort((a, b) => b.updatedAt - a.updatedAt));
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if ((rightMode === 'ai' || rightMode === 'split') && aiScrollRef.current) {
      aiScrollRef.current.scrollTop = aiScrollRef.current.scrollHeight;
    }
  }, [aiMessages, rightMode]);

  const lineCount = useMemo(() => Math.max(1, code.split('\n').length), [code]);
  const highlightedNodes = useMemo(() => {
    const padded = code.endsWith('\n') ? `${code} ` : code;
    return renderPrismNodes(tokenizePython(padded), 'py');
  }, [code]);

  const activeSavedScript = useMemo(
    () => savedScripts.find((s) => s.id === activeId) || null,
    [savedScripts, activeId]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!activeSavedScript) return false;
    return (
      activeSavedScript.code !== code ||
      activeSavedScript.title !== (title.trim() || 'Untitled script') ||
      (activeSavedScript.stdin || '') !== stdinText
    );
  }, [activeSavedScript, code, title, stdinText]);

  const persistScripts = async (next: PythonScript[]) => {
    const sorted = [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    setSavedScripts(sorted);
    await dbPut('kv', { key: KV_SCRIPTS_KEY, value: sorted });
  };

  const handleRun = () => {
    const res = runPythonOffline(code, stdinText);
    setResult(res);
    if (rightMode === 'ai') setRightMode('split');
  };

  const handleSave = async () => {
    const cleanTitle = title.trim() || 'Untitled script';
    const now = Date.now();
    if (activeId) {
      const exists = savedScripts.some((s) => s.id === activeId);
      if (exists) {
        const next = savedScripts.map((s) =>
          s.id === activeId
            ? { ...s, title: cleanTitle, code, stdin: stdinText, updatedAt: now }
            : s
        );
        await persistScripts(next);
        onToast(`Saved "${cleanTitle}"`);
        return;
      }
    }
    const newScript: PythonScript = {
      id: uid(),
      title: cleanTitle,
      code,
      stdin: stdinText,
      updatedAt: now,
    };
    setActiveId(newScript.id);
    await persistScripts([newScript, ...savedScripts]);
    onToast(`Saved "${cleanTitle}" to Recent Files`);
  };

  const handleDeleteSaved = async (id: string) => {
    const next = savedScripts.filter((s) => s.id !== id);
    if (activeId === id) setActiveId(null);
    await persistScripts(next);
    onToast('Deleted saved script');
  };

  const handleLoadStarter = (tpl: StarterTemplate) => {
    setActiveId(null);
    setTitle(tpl.title);
    setCode(tpl.code);
    const nextStdin = tpl.stdin || '';
    setStdinText(nextStdin);
    setResult(runPythonOffline(tpl.code, nextStdin));
  };

  const handleLoadSaved = async (script: PythonScript) => {
    setActiveId(script.id);
    setTitle(script.title);
    setCode(script.code);
    const nextStdin = script.stdin || '';
    setStdinText(nextStdin);
    setResult(runPythonOffline(script.code, nextStdin));
    const touched = savedScripts.map((s) =>
      s.id === script.id ? { ...s, updatedAt: Date.now() } : s
    );
    await persistScripts(touched);
  };

  const handleNewBlank = () => {
    setActiveId(null);
    setTitle('New Script');
    const starter = '# Write Python 3 code here\nprint("Hello, Slate!")\n';
    setCode(starter);
    setStdinText('');
    setResult(null);
    textareaRef.current?.focus();
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      onToast('Copied Python code');
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      onToast('Copy not available on this device');
    }
  };

  const insertAtCursor = (snippet: string, cursorBack = 0) => {
    const el = textareaRef.current;
    if (!el) {
      setCode((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? code.length;
    const end = el.selectionEnd ?? code.length;
    const next = code.slice(0, start) + snippet + code.slice(end);
    setCode(next);
    const targetPos = start + snippet.length - cursorBack;
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(targetPos, targetPos);
    });
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      insertAtCursor('    ');
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleRun();
      return;
    }
    if (e.key === 'Enter') {
      const el = e.currentTarget;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (start === end) {
        const before = code.slice(0, start);
        const lineStart = before.lastIndexOf('\n') + 1;
        const currentLine = before.slice(lineStart);
        const indentMatch = currentLine.match(/^[ ]*/);
        const baseIndent = indentMatch ? indentMatch[0] : '';
        const trimmed = currentLine.trimEnd();
        const extra = trimmed.endsWith(':') ? '    ' : '';
        if (baseIndent || extra) {
          e.preventDefault();
          insertAtCursor('\n' + baseIndent + extra);
        }
      }
    }
  };

  const handleEditorScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = ta.scrollTop;
      highlightRef.current.scrollLeft = ta.scrollLeft;
    }
  };

  const submitAiQuestion = (rawPrompt?: string) => {
    const q = (rawPrompt ?? aiQuestion).trim();
    if (!q) return;
    const reply = askPythonTutorOffline({
      question: q,
      code,
      error: result?.error ?? null,
      output: result?.output ?? '',
    });
    setAiMessages((prev) => [
      ...prev,
      { id: uid(), role: 'child', text: q },
      { id: uid(), role: 'ai', reply },
    ]);
    if (!rawPrompt) setAiQuestion('');
    if (rightMode === 'console') setRightMode('split');
  };

  const loadAiExampleInEditor = (snippet: string, exampleTitle?: string) => {
    setActiveId(null);
    if (exampleTitle) setTitle(exampleTitle.slice(0, 28));
    setCode(snippet);
    setStdinText('');
    setResult(runPythonOffline(snippet, ''));
    onToast('Loaded example & ran it!');
  };

  const outLines = result?.output ? result.output.replace(/\n$/, '').split('\n').length : 0;

  const quickAiPrompts = [
    ...(result?.error ? ['Explain my error'] : []),
    'What does my code do?',
    'How do loops work?',
    'Strings & slicing',
    'What is Pandas?',
    'Explain Linear Regression',
    'How to draw a chart?',
  ];

  const showConsole = rightMode === 'split' || rightMode === 'console';
  const showAi = rightMode === 'split' || rightMode === 'ai';

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 pb-8">
      {/* Top Action & Script Header */}
      <div className="slate-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowRecentSidebar((v) => !v)}
            aria-label={showRecentSidebar ? 'Hide Recent Files sidebar' : 'Show Recent Files sidebar'}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-sm font-medium transition whitespace-nowrap shrink-0 ${
              showRecentSidebar ? 'slate-btn-inv' : 'slate-btn'
            }`}
          >
            {showRecentSidebar ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
            Recent Files ({savedScripts.length})
          </button>

          <input
            type="text"
            aria-label="Python script title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Script name"
            className="slate-input min-h-[40px] w-44 max-w-full px-3 text-sm font-semibold sm:w-56"
          />

          <span className="text-xs text-[var(--mute)] tabular-nums">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'} · NumPy · Pandas · Matplotlib · ML
            {hasUnsavedChanges ? ' · Unsaved edits' : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleNewBlank}
            className="slate-btn flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-sm font-medium whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="h-4 w-4" />
            New
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="slate-btn flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-sm font-medium whitespace-nowrap shrink-0"
          >
            <Save className="h-4 w-4" />
            Save
          </button>
          <button
            type="button"
            onClick={handleCopyCode}
            className="slate-btn flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-sm font-medium whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="h-4 w-4 text-[var(--or)]" /> : <Copy className="h-4 w-4" />}
            Copy
          </button>
          <button
            type="button"
            onClick={() => {
              setRightMode((m) => (m === 'ai' ? 'split' : 'ai'));
              window.requestAnimationFrame(() => aiInputRef.current?.focus());
            }}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold whitespace-nowrap shrink-0 ${
              rightMode === 'ai' ? 'slate-btn-inv' : 'slate-btn'
            }`}
          >
            <Bot className="h-4 w-4 text-[var(--or)]" />
            Python AI
          </button>
          <button
            type="button"
            onClick={handleRun}
            className="slate-btn-or flex min-h-[40px] items-center gap-1.5 rounded-xl px-5 text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4" />
            Run Code
          </button>
        </div>
      </div>

      {/* Starter Practice Examples Strip */}
      <div className="slate-card flex flex-wrap items-center gap-1.5 px-4 py-2.5">
        <span className="mr-1.5 text-xs font-semibold text-[var(--mute)]">Examples:</span>
        {STARTER_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => handleLoadStarter(tpl)}
            className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition whitespace-nowrap shrink-0 ${
              !activeId && title === tpl.title
                ? 'bg-[var(--inv)] text-[var(--invt)]'
                : 'bg-[var(--card2)] text-[var(--ink)] hover:bg-[var(--or-soft)]'
            }`}
          >
            {tpl.title}
          </button>
        ))}
      </div>

      {/* Main Studio Workspace: Recent Files Sidebar + Editor + Output & Python AI */}
      <div className="flex flex-col items-stretch gap-4 lg:flex-row">
        {/* Recent Files Sidebar */}
        {showRecentSidebar && (
          <aside className="slate-card flex w-full shrink-0 flex-col overflow-hidden lg:w-60">
            <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--card2)] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <FolderClock className="h-4 w-4 text-[var(--or)]" />
                <h2 className="text-sm font-semibold text-[var(--ink)]">Recent Files</h2>
              </div>
              <span className="text-xs text-[var(--mute)] tabular-nums">{savedScripts.length} saved</span>
            </div>

            <div className="max-h-[260px] flex-1 space-y-1.5 overflow-y-auto p-2.5 lg:max-h-[580px]">
              {savedScripts.length === 0 ? (
                <div className="space-y-3 rounded-xl border border-dashed border-[var(--line)] bg-[var(--bg)] p-4 text-center">
                  <p className="text-xs leading-relaxed text-[var(--mute)]">
                    No saved scripts yet. Save scripts to switch between them here anytime.
                  </p>
                  <button
                    type="button"
                    onClick={handleSave}
                    className="slate-btn-or inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Current Script
                  </button>
                </div>
              ) : (
                savedScripts.map((sc) => {
                  const isActive = activeId === sc.id;
                  return (
                    <div
                      key={sc.id}
                      className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition ${
                        isActive
                          ? 'border-[var(--or)] bg-[var(--or-soft)]'
                          : 'border-transparent bg-[var(--bg)] hover:border-[var(--line)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadSaved(sc)}
                        className="flex min-w-0 flex-1 items-start gap-2 text-left"
                      >
                        <FileCode2
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            isActive ? 'text-[var(--or)]' : 'text-[var(--mute)]'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-[var(--ink)]">
                            {sc.title}
                          </div>
                          <div className="mt-0.5 truncate text-xs text-[var(--mute)] tabular-nums">
                            {sc.code.split('\n').length} lines · {formatRelativeTime(sc.updatedAt)}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        aria-label={`Delete ${sc.title}`}
                        onClick={() => handleDeleteSaved(sc.id)}
                        className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-lg text-[var(--mute)] transition hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Right Workspace Grid: Syntax-Highlighted Editor + Console + Offline Python AI */}
        <div className="grid min-w-0 flex-1 items-stretch gap-4 lg:grid-cols-12">
          {/* Code Editor (6 cols on lg) */}
          <div className="slate-card flex flex-col overflow-hidden lg:col-span-6">
            {/* Tablet-Friendly Syntax Quick-Insert Strip */}
            <div className="flex items-center gap-1 overflow-x-auto border-b border-[var(--line)] bg-[var(--card2)] px-3 py-2">
              {QUICK_KEYS.map((qk) => (
                <button
                  key={qk.label}
                  type="button"
                  onClick={() => insertAtCursor(qk.insert, qk.cursorBack || 0)}
                  className="slate-btn min-h-[34px] rounded-lg px-2.5 font-mono text-xs font-medium whitespace-nowrap shrink-0"
                >
                  {qk.label}
                </button>
              ))}
            </div>

            {/* Numbered + PrismJS Highlighted Code Editor */}
            <div className="relative flex min-h-[380px] flex-1 bg-[var(--card)] lg:min-h-[540px]">
              <div
                ref={gutterRef}
                aria-hidden="true"
                className="w-12 flex-none select-none overflow-hidden border-r border-[var(--line)] bg-[var(--card2)] py-3 pr-2.5 text-right font-mono text-sm leading-6 text-[var(--mute)] tabular-nums"
              >
                {Array.from({ length: lineCount }, (_, idx) => (
                  <div key={idx}>{idx + 1}</div>
                ))}
              </div>

              <div className="relative min-h-[380px] flex-1 overflow-hidden lg:min-h-[540px]">
                {/* Highlighted Underlay */}
                <pre
                  ref={highlightRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 m-0 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-sm leading-6 text-[var(--ink)]"
                >
                  {highlightedNodes}
                </pre>

                {/* Transparent Input Textarea Overlay */}
                <textarea
                  ref={textareaRef}
                  aria-label="Python code editor"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  onKeyDown={handleEditorKeyDown}
                  onScroll={handleEditorScroll}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                  autoCorrect="off"
                  className="relative z-10 h-full min-h-[380px] w-full resize-none overflow-auto whitespace-pre-wrap break-words bg-transparent p-3 font-mono text-sm leading-6 text-transparent caret-[var(--or)] selection:bg-[var(--or)]/30 focus:outline-none lg:min-h-[540px]"
                />
              </div>
            </div>
          </div>

          {/* Right Deck: Output Console & Offline Python AI Helper (6 cols on lg) */}
          <div className="flex flex-col gap-3 lg:col-span-6">
            {/* Mode Switcher: Split (Both Visible) | Output | Python AI */}
            <div className="slate-card flex items-center gap-1.5 p-1.5">
              <button
                type="button"
                onClick={() => setRightMode('split')}
                className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs sm:text-sm font-medium transition whitespace-nowrap ${
                  rightMode === 'split'
                    ? 'bg-[var(--inv)] text-[var(--invt)]'
                    : 'text-[var(--mute)] hover:text-[var(--ink)]'
                }`}
              >
                Output + AI Split
              </button>
              <button
                type="button"
                onClick={() => setRightMode('console')}
                className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs sm:text-sm font-medium transition whitespace-nowrap ${
                  rightMode === 'console'
                    ? 'bg-[var(--inv)] text-[var(--invt)]'
                    : 'text-[var(--mute)] hover:text-[var(--ink)]'
                }`}
              >
                <Terminal className="h-4 w-4" />
                Console Only
              </button>
              <button
                type="button"
                onClick={() => setRightMode('ai')}
                className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs sm:text-sm font-semibold transition whitespace-nowrap ${
                  rightMode === 'ai'
                    ? 'bg-[var(--or)] text-white'
                    : 'text-[var(--ink)] hover:bg-[var(--or-soft)]'
                }`}
              >
                <Bot className="h-4 w-4" />
                Python AI
              </button>
            </div>

            {showConsole && (
              <div className="flex flex-col gap-3">
                {/* Output & Plots Console */}
                <div className="flex flex-col overflow-hidden rounded-[22px] border border-[var(--line)] bg-[#111111] text-[#f2f2ef] shadow-sm">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">Console</span>
                      {result && (
                        <span className="text-xs text-[#9e9e98] tabular-nums">
                          {result.durationMs} ms · {outLines} {outLines === 1 ? 'line' : 'lines'}
                          {result.plots.length > 0
                            ? ` · ${result.plots.length} ${result.plots.length === 1 ? 'chart' : 'charts'}`
                            : ''}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setResult(null)}
                      className="flex min-h-[30px] items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-white transition hover:bg-white/15 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Clear
                    </button>
                  </div>

                  <div
                    className={`space-y-3 overflow-auto p-4 font-mono text-sm leading-6 ${
                      rightMode === 'split' ? 'max-h-[210px] min-h-[150px]' : 'max-h-[380px] min-h-[240px]'
                    }`}
                  >
                    {!result ? (
                      <p className="text-[#8d8d89]">
                        Tap Run Code (or press Ctrl+Enter) to run Python, Pandas, NumPy, Matplotlib, or ML code.
                      </p>
                    ) : (
                      <>
                        {result.plots.length > 0 && (
                          <div className="space-y-3 font-sans">
                            {result.plots.map((fig) => (
                              <PythonPlotView key={fig.id} figure={fig} />
                            ))}
                          </div>
                        )}

                        {result.output ? (
                          <pre className="whitespace-pre-wrap break-words text-[#f5f5f2]">
                            {result.output}
                          </pre>
                        ) : (
                          !result.error &&
                          result.plots.length === 0 && (
                            <p className="text-[#8d8d89]">Program finished with no printed output.</p>
                          )
                        )}

                        {result.error && (
                          <div className="space-y-2 rounded-xl border border-[#f87171]/40 bg-[#2a1212] p-3 font-sans text-[#ffd6d2]">
                            <div className="flex items-start gap-2">
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#f87171]" />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-[#fca5a5]">Error</div>
                                <div className="mt-0.5 break-words font-mono text-xs leading-relaxed">
                                  {result.error}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => submitAiQuestion('Explain my error')}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#ff6b1a] px-3 text-xs font-semibold text-white whitespace-nowrap"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              Ask Python AI to Fix This
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Program Input (collapsed footprint when split) */}
                {rightMode === 'console' && (
                  <div className="slate-card p-3.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label htmlFor="python-stdin" className="text-sm font-semibold text-[var(--ink)]">
                        Program Input
                      </label>
                      <span className="text-xs text-[var(--mute)]">One line per input() call</span>
                    </div>
                    <textarea
                      id="python-stdin"
                      value={stdinText}
                      onChange={(e) => setStdinText(e.target.value)}
                      rows={2}
                      placeholder="Optional input lines for input()..."
                      className="slate-input w-full resize-none p-2.5 font-mono text-sm"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Simple Offline Python AI Helper (Always visible in Split & AI modes) */}
            {showAi && (
              <div className="slate-card flex flex-1 flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--card2)] px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Bot className="h-4 w-4 text-[var(--or)]" />
                    <div>
                      <h2 className="text-sm font-semibold text-[var(--ink)]">
                        Python AI Helper
                      </h2>
                      <p className="text-xs text-[var(--mute)]">
                        Simple 100% offline Python assistant for doubts &amp; errors
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiMessages((prev) => prev.slice(0, 1))}
                    className="slate-btn min-h-[30px] rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    Reset Chat
                  </button>
                </div>

                {/* Quick Doubt Buttons */}
                <div className="flex flex-wrap gap-1.5 border-b border-[var(--line)] px-3 py-2">
                  {quickAiPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => submitAiQuestion(prompt)}
                      className={`min-h-[30px] rounded-lg px-2.5 text-xs font-medium transition whitespace-nowrap ${
                        prompt === 'Explain my error'
                          ? 'bg-[var(--danger-bg)] text-[var(--danger)] border border-[var(--danger)]/40'
                          : 'bg-[var(--card2)] text-[var(--ink)] hover:bg-[var(--or-soft)]'
                      }`}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                {/* Conversation Messages */}
                <div
                  ref={aiScrollRef}
                  className={`flex-1 space-y-2.5 overflow-y-auto p-3.5 ${
                    rightMode === 'split' ? 'max-h-[210px] min-h-[150px]' : 'max-h-[360px] min-h-[240px]'
                  }`}
                >
                  {aiMessages.map((msg) =>
                    msg.role === 'child' ? (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl bg-[var(--inv)] px-3.5 py-2 text-sm text-[var(--invt)]">
                          {msg.text}
                        </div>
                      </div>
                    ) : (
                      <div
                        key={msg.id}
                        className="slate-subcard space-y-2 p-3 text-sm text-[var(--ink)]"
                      >
                        {msg.reply?.title && (
                          <div className="font-semibold text-[var(--ink)]">{msg.reply.title}</div>
                        )}
                        <p className="leading-relaxed text-[var(--mute)]">{msg.reply?.answer}</p>

                        {msg.reply?.tips && msg.reply.tips.length > 0 && (
                          <ul className="space-y-1 text-xs leading-relaxed text-[var(--mute)]">
                            {msg.reply.tips.map((tip, i) => (
                              <li key={i}>• {tip}</li>
                            ))}
                          </ul>
                        )}

                        {msg.reply?.codeExample && (
                          <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)]">
                            <pre className="overflow-x-auto p-2.5 font-mono text-xs leading-5 text-[var(--ink)]">
                              {msg.reply.codeExample}
                            </pre>
                            <div className="flex justify-end border-t border-[var(--line)] bg-[var(--card2)] px-2.5 py-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  loadAiExampleInEditor(msg.reply!.codeExample!, msg.reply?.title)
                                }
                                className="slate-btn-or flex min-h-[30px] items-center gap-1 rounded-lg px-3 text-xs font-semibold whitespace-nowrap"
                              >
                                <Play className="h-3 w-3" />
                                Try in Editor
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>

                {/* Ask Doubt Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitAiQuestion();
                  }}
                  className="flex items-center gap-2 border-t border-[var(--line)] p-3"
                >
                  <input
                    ref={aiInputRef}
                    type="text"
                    aria-label="Ask Python AI a question"
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    placeholder="Ask any Python doubt (e.g. what is a loop, fix error)..."
                    className="slate-input min-h-[40px] min-w-0 flex-1 px-3 text-sm"
                  />
                  <button
                    type="submit"
                    className="slate-btn-or flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-sm font-semibold whitespace-nowrap shrink-0"
                  >
                    <Send className="h-4 w-4" />
                    Ask
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
