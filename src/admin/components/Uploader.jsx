import { useRef, useState } from 'react';
import { useAdminData } from '../AdminData';
import { useToast } from '../ui';

// Drag-and-drop / click-to-browse upload zone. Calls onUploaded(createdPhotos).
export default function Uploader({ onUploaded, compact = false }) {
  const { upload } = useAdminData();
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);

  async function handle(fileList) {
    const files = [...fileList].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    setBusy(files.length);
    try {
      // Upload in batches of 10 to keep requests reasonable.
      const created = [];
      const failed = [];
      for (let i = 0; i < files.length; i += 10) {
        const res = await upload(files.slice(i, i + 10)).catch((e) => ({ created: [], failed: files.slice(i, i + 10).map((f) => f.name), error: e.message }));
        created.push(...res.created);
        failed.push(...(res.failed || []));
      }
      if (created.length) toast(`Uploaded ${created.length} photo${created.length > 1 ? 's' : ''}`);
      if (failed.length) toast(`Could not upload: ${failed.join(', ')}`, 'error');
      onUploaded?.(created);
    } finally {
      setBusy(0);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); handle(e.dataTransfer.files); }}
      onClick={() => !busy && input.current?.click()}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed text-center transition ${
        over ? 'border-stone-600 bg-stone-50' : 'border-stone-300 bg-white hover:border-stone-400'
      } ${compact ? 'px-4 py-5' : 'px-6 py-10'}`}
    >
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple hidden onChange={(e) => handle(e.target.files)} />
      {busy ? (
        <p className="text-sm text-stone-600">Uploading {busy} photo{busy > 1 ? 's' : ''}…</p>
      ) : (
        <>
          <p className="text-sm font-medium text-stone-800">Drop photos here or click to upload</p>
          <p className="mt-1 text-xs text-stone-500">JPG, PNG, WebP, GIF or AVIF · up to 30 MB each · ratio is detected automatically</p>
        </>
      )}
    </div>
  );
}
