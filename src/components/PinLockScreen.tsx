import React, { useCallback, useEffect, useState } from 'react';
import { Briefcase, Delete, Lock, ShieldCheck } from 'lucide-react';
import { playClick, playCorrect, playWrong } from '../lib/sound';

const UNLOCK_STORAGE_KEY = 'firma_os_unlocked_v1';
const PIN_SALT = 'firma-os-dtb-b2::';
// SHA-256 of "firma-os-dtb-b2::0403"
const DEFAULT_PIN_HASH =
  '3c6881c1821bfe6d17c78c08843875ae920e9730cc250c7b7df0da6f8b4f9ec3';

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback only if subtle crypto is unavailable on non-secure origins
  return input === `${PIN_SALT}0403` ? DEFAULT_PIN_HASH : 'mismatch';
}

export function isDeviceUnlocked(): boolean {
  try {
    return localStorage.getItem(UNLOCK_STORAGE_KEY) === DEFAULT_PIN_HASH;
  } catch {
    return false;
  }
}

export function lockDevice(): void {
  try {
    localStorage.removeItem(UNLOCK_STORAGE_KEY);
  } catch {
    // ignore
  }
}

interface PinLockScreenProps {
  onUnlock: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ onUnlock }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);

  const verifyPin = useCallback(
    async (candidate: string) => {
      setChecking(true);
      try {
        const hash = await sha256Hex(`${PIN_SALT}${candidate}`);
        if (hash === DEFAULT_PIN_HASH) {
          playCorrect(3);
          try {
            localStorage.setItem(UNLOCK_STORAGE_KEY, DEFAULT_PIN_HASH);
          } catch {
            // ignore
          }
          onUnlock();
        } else {
          playWrong();
          setError(true);
          setTimeout(() => {
            setPin('');
            setError(false);
          }, 550);
        }
      } finally {
        setChecking(false);
      }
    },
    [onUnlock]
  );

  const handleDigit = useCallback(
    (d: string) => {
      if (checking || pin.length >= 4) return;
      playClick();
      const next = pin + d;
      setPin(next);
      setError(false);
      if (next.length === 4) {
        void verifyPin(next);
      }
    },
    [checking, pin, verifyPin]
  );

  const handleBackspace = useCallback(() => {
    if (checking) return;
    playClick();
    setPin((p) => p.slice(0, -1));
    setError(false);
  }, [checking]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDigit, handleBackspace]);

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="os-grid-bg flex min-h-screen items-center justify-center p-4">
      <div className="os-window animate-pop w-full max-w-sm rounded-3xl p-7 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-xl shadow-amber-500/25">
          <Briefcase className="h-7 w-7 stroke-[2.3]" />
        </div>

        <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1 font-mono text-[11px] font-semibold text-amber-300">
          <Lock className="h-3 w-3" />
          FIRMA-OS · MITARBEITER-LOGIN
        </div>

        <h1 className="mt-3 text-xl font-extrabold text-white">Вход на рабочую станцию</h1>
        <p className="mt-1 text-xs text-slate-400">
          Введите 4-значный PIN-код доступа (устройство запомнит вход).
        </p>

        {/* PIN Dots */}
        <div className="my-6 flex items-center justify-center gap-4">
          {[0, 1, 2, 3].map((i) => {
            const filled = i < pin.length;
            return (
              <div
                key={i}
                className={`h-4 w-4 rounded-full border-2 transition-all duration-150 ${
                  error
                    ? 'scale-110 border-rose-500 bg-rose-500'
                    : filled
                      ? 'scale-110 border-amber-400 bg-amber-400 shadow-lg shadow-amber-400/40'
                      : 'border-slate-600 bg-slate-900'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <div className="mb-4 text-xs font-semibold text-rose-400">
            Неверный PIN-код. Попробуйте ещё раз.
          </div>
        )}

        {/* Mobile-Friendly Keypad */}
        <div className="mx-auto grid max-w-[260px] grid-cols-3 gap-2.5">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => handleDigit(k)}
              className="flex h-14 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-900/80 font-mono text-xl font-bold text-slate-100 transition hover:border-amber-400/50 hover:bg-slate-800 active:scale-95"
            >
              {k}
            </button>
          ))}
          <div className="flex h-14 items-center justify-center text-slate-600">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="flex h-14 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-900/80 font-mono text-xl font-bold text-slate-100 transition hover:border-amber-400/50 hover:bg-slate-800 active:scale-95"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Backspace"
            className="flex h-14 items-center justify-center rounded-2xl border border-slate-800 bg-slate-950/80 text-slate-400 transition hover:border-slate-600 hover:text-slate-100 active:scale-95"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
