import React, {useState} from 'react';
import {Download, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{compact?: boolean; showFallback?: boolean}> = ({
  compact,
  showFallback,
}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (!showFallback) return null;
    return (
      <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 text-xs font-medium text-[#475569] text-center">
        Kinecutter is installed in standalone PWA mode
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-1.5 rounded-lg tf-gradient-bg text-white hover:opacity-95 transition-opacity duration-150 whitespace-nowrap shrink-0 ${
          compact
            ? 'px-2.5 py-1.5 text-xs font-semibold'
            : 'px-4 py-2.5 text-xs font-bold w-full justify-center'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS || showFallback) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:border-[#8B5CF6]/50 transition-colors whitespace-nowrap shrink-0 ${
            compact
              ? 'px-2.5 py-1.5 text-xs font-semibold'
              : 'px-4 py-2.5 text-xs font-semibold w-full justify-center'
          }`}
        >
          <Download className="w-3.5 h-3.5 text-[#8B5CF6]" />
          <span>{isIOS ? 'Install on iPhone' : 'How to Install PWA'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-[#0F172A]">
                  Install Kinecutter App
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-full text-[#64748B] hover:bg-[#F8FAFC]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#475569] leading-relaxed">
                {isIOS ? (
                  <>
                    1. Tap the <strong>Share</strong> icon in Safari toolbar.
                    <br />
                    2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  </>
                ) : (
                  <>
                    Open your browser menu (or address bar install icon) and select{' '}
                    <strong>Install Kinecutter</strong> / <strong>Add to Home screen</strong> for
                    instant offline access.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#06B6D4] text-white text-xs font-bold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
