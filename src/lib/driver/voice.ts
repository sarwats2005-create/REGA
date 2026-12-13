'use client';

import { useCallback, useEffect, useState } from 'react';

// Spoken turn instructions with the phone's own voice (no sound files, nothing sent anywhere).
// Many phones have no Kurdish voice: then the driver gets the text only.
// OFF until the driver turns it on (owner 2026-12-13: navigation is visual first); the choice is kept.

const KEY = 'rega-voice';
const LANG: Record<string, string[]> = { en: ['en'], ar: ['ar'], tr: ['tr'], ckb: ['ckb', 'ku'] };

function pickVoice(locale: string): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const wanted = LANG[locale] ?? [locale];
  return window.speechSynthesis.getVoices().find((v) => wanted.some((w) => v.lang.toLowerCase().startsWith(w))) ?? null;
}

/** speak(text) when the voice is on and the phone has a voice for this language. */
export function useVoice(locale: string): { on: boolean; toggle: () => void; available: boolean; speak: (text: string) => void } {
  // Only used on the navigation screen, which opens after a tap (never drawn by the server).
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(KEY) === 'on';
    } catch {
      return false;
    }
  });
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(() => pickVoice(locale));

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    // Phones load their voices a moment after the page: pick again when they arrive.
    const load = () => setVoice(pickVoice(locale));
    window.speechSynthesis.addEventListener('voiceschanged', load);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load);
  }, [locale]);

  const toggle = useCallback(() => {
    setOn((current) => {
      const next = !current;
      try {
        localStorage.setItem(KEY, next ? 'on' : 'off');
      } catch {
        // ignore
      }
      if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
      return next;
    });
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!on || !voice || !('speechSynthesis' in window)) return;
      const say = new SpeechSynthesisUtterance(text);
      say.voice = voice;
      say.lang = voice.lang;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(say);
    },
    [on, voice],
  );

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  return { on, toggle, available: voice !== null, speak };
}
