import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    const url = typeof window !== 'undefined' ? window.location.origin : '';
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in restricted frames
    }
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          className="slate-pill !border-[var(--or)] !bg-[var(--or)] !text-white"
          title="Install Slate as an app on your Android tablet or phone"
        >
          <Download className="h-[16px] w-[16px]" />
          <span className="hidden sm:inline">Install App</span>
          <span className="sm:hidden">Install</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="slate-btn-or flex min-h-[46px] items-center gap-2 rounded-xl px-5 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          Install App
        </button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="slate-card w-full max-w-md space-y-4 p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--or)] text-white">
                  <Smartphone className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-serif-display text-xl italic text-[var(--ink)]">
                    Install Slate App
                  </h3>
                  <p className="text-xs text-[var(--mute)]">
                    Runs full-screen offline on your Home Screen
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close install guide"
                onClick={() => setShowGuide(false)}
                className="slate-btn flex h-9 w-9 items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <p className="slate-subcard p-3.5 text-sm leading-relaxed text-[var(--mute)]">
                1. Tap the <strong className="text-[var(--ink)]">Share</strong> button in Safari.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-[var(--ink)]">Add to Home Screen</strong>.
              </p>
            ) : (
              <div className="slate-subcard space-y-2 p-3.5 text-sm leading-relaxed text-[var(--mute)]">
                <p>
                  <strong className="text-[var(--ink)]">Chrome (Android / Desktop):</strong> Open
                  the browser menu <strong className="text-[var(--ink)]">(⋮)</strong> and tap{' '}
                  <strong className="text-[var(--ink)]">Install app</strong> or{' '}
                  <strong className="text-[var(--ink)]">Add to Home screen</strong>.
                </p>
                <p>
                  <strong className="text-[var(--ink)]">Firefox (Android):</strong> Tap menu{' '}
                  <strong className="text-[var(--ink)]">(⋮) → Install</strong> (or{' '}
                  <strong className="text-[var(--ink)]">Add app to Home screen</strong>).
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="slate-btn flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold whitespace-nowrap"
              >
                {copied ? <Check className="h-4 w-4 text-[var(--or)]" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied Link' : 'Copy App Link'}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="slate-btn-inv min-h-[44px] rounded-xl px-5 text-sm font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
