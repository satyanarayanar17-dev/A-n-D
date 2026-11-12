'use client';
import { useId } from 'react';
import type { ImageUpload } from './use-image-upload';

/** Choose a photo, see it before sending, take it back out. JPEG, PNG or WebP; the API strips location data from it. */
export function ImagePicker({ upload, label, hint, required = false }: { upload: ImageUpload; label: string; hint?: string; required?: boolean }) {
  const id = useId();
  const { file, preview, error, status } = upload;
  return (
    <div className="co-picker">
      <p className="co-picker-label" id={`${id}-label`}>{label}{required ? null : <span className="ad-muted"> (optional)</span>}</p>
      {preview && file ? (
        <div className="co-picker-preview">
          <img src={preview} alt="The photo you chose" />
          <div className="co-picker-meta">
            <span>{file.name.length > 36 ? `${file.name.slice(0, 33)}\u2026` : file.name}</span>
            <span className="ad-muted">{status === 'uploading' ? 'Uploading\u2026' : status === 'ready' ? 'Uploaded' : `${(file.size / 1024 / 1024).toFixed(1)} MB`}</span>
            <button type="button" className="co-linkbutton" onClick={() => upload.clear()} disabled={status === 'uploading'}>Remove</button>
          </div>
        </div>
      ) : (
        <label className="co-picker-drop" htmlFor={id}>
          <span className="co-picker-icon" aria-hidden="true">+</span>
          <span className="co-picker-title">Choose a photo</span>
          <span className="co-picker-hint">{hint ?? 'JPEG, PNG or WebP, up to 5 MB.'}</span>
        </label>
      )}
      <input
        id={id} className="ad-visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" aria-labelledby={`${id}-label`} aria-describedby={error ? `${id}-error` : undefined}
        onChange={event => { upload.choose(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ''; }}
      />
      {error ? <p className="ad-form-message co-message" data-state="error" id={`${id}-error`} role="alert">{error}</p> : null}
    </div>
  );
}
