'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { checkImageFile, parseUploadResponse } from '@/lib/community';

export type UploadStatus = 'idle' | 'uploading' | 'ready' | 'error';

/**
 * One photo on its way to After Hours. Choosing a file only checks it and shows a preview; the upload happens when the
 * member sends the form (`ensure`), once, and its id is kept so a second attempt after a typo in the caption does not
 * use up another upload (the API allows only a few an hour). The browser never sees the member's token: the upload goes
 * to this site's own /api/community/uploads route.
 */
export function useImageUpload(purpose: 'FIT' | 'IDEA') {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [status, setStatus] = useState<UploadStatus>('idle');
  const [error, setError] = useState('');
  const mediaId = useRef<string | null>(null);

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = useCallback((next: File | null) => {
    mediaId.current = null;
    setStatus('idle');
    if (!next) { setFile(null); setError(''); return; }
    const problem = checkImageFile(next);
    if (problem) { setFile(null); setError(problem); return; }
    setError('');
    setFile(next);
  }, []);

  const clear = useCallback(() => { mediaId.current = null; setFile(null); setError(''); setStatus('idle'); }, []);
  /** Forget the uploaded id (the API no longer accepts it) but keep the chosen photo, so the next send uploads it again. */
  const forget = useCallback(() => { mediaId.current = null; setStatus('idle'); }, []);

  /** The uploaded photo's id, uploading it first if needed. Null (with `error` set) when it could not be done. */
  const ensure = useCallback(async (): Promise<string | null> => {
    if (mediaId.current) return mediaId.current;
    if (!file) { setError('Choose a photo first.'); return null; }
    setStatus('uploading');
    setError('');
    try {
      const body = new FormData();
      body.set('purpose', purpose);
      body.set('file', file);
      const response = await fetch('/api/community/uploads', { method: 'POST', body, credentials: 'same-origin' });
      const outcome = parseUploadResponse(response.status, await response.json().catch(() => null));
      if (!outcome.ok) { setStatus('error'); setError(outcome.message); return null; }
      mediaId.current = outcome.mediaId;
      setStatus('ready');
      return outcome.mediaId;
    } catch {
      setStatus('error');
      setError('We could not upload your photo. Check your connection and try again.');
      return null;
    }
  }, [file, purpose]);

  return { file, preview, status, error, choose, clear, forget, ensure, uploaded: status === 'ready' };
}

export type ImageUpload = ReturnType<typeof useImageUpload>;
