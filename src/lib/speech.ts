// Nhập bằng giọng nói qua Web Speech API có sẵn của trình duyệt (miễn phí). Chỉ nghe khi bấm micro.
// Lưu ý quyền riêng tư: trên Chrome / Android, giọng nói được gửi tới máy chủ nhận dạng của Google để chuyển thành chữ.
import { useEffect, useState } from 'react';

interface SR { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }

const Ctor = (): (new () => SR) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
export const speechSupported = () => typeof window !== 'undefined' && !!Ctor();

/** Bật/tắt nghe; gọi onText với đoạn đã nhận dạng xong. */
export function useSpeech(onText: (t: string) => void) {
  const [rec, setRec] = useState<SR | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => rec?.stop(), [rec]);
  const start = () => {
    const C = Ctor(); if (!C) { setError('Trình duyệt này chưa hỗ trợ nhập bằng giọng nói.'); return; }
    const r = new C(); r.lang = 'vi-VN'; r.interimResults = false; r.continuous = false;
    r.onresult = (e) => { const t = Array.from(e.results).filter((x) => x.isFinal).map((x) => x[0].transcript).join(' ').trim(); if (t) onText(t); };
    r.onend = () => setRec(null);
    r.onerror = (e) => { setError(e.error === 'not-allowed' ? 'Chưa cho phép dùng micro.' : 'Không nghe rõ, thử lại nhé.'); setRec(null); };
    setError(null); r.start(); setRec(r);
  };
  return { listening: !!rec, start, stop: () => rec?.stop(), error };
}
