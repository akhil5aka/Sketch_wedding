/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';

const Ctx = createContext(null);

let uploadMode = null;

async function uploadLocal(files) {
  const form = new FormData();
  for (const f of files) form.append('files', f);
  return api('/admin/photos', { method: 'POST', form });
}

// Hosted on Vercel: send each file straight to Blob storage, then register it.
async function uploadToBlob(files) {
  const { upload } = await import('@vercel/blob/client');
  const created = [];
  const failed = [];
  for (const file of files) {
    try {
      const bmp = await createImageBitmap(file);
      const { width, height } = bmp;
      bmp.close();
      const blob = await upload(`photos/${file.name.replace(/[^\w.-]+/g, '-')}`, file, { access: 'public', handleUploadUrl: '/api/admin/blob' });
      created.push(await api('/admin/photos/register', { method: 'POST', body: { url: blob.url, width, height, name: file.name } }));
    } catch {
      failed.push(file.name);
    }
  }
  return { created, failed };
}

export function AdminDataProvider({ children, enabled = true }) {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);

  const reloadPhotos = useCallback(async () => {
    const list = await api('/admin/photos');
    setPhotos(list);
    setLoading(false);
    return list;
  }, []);

  useEffect(() => {
    if (enabled) reloadPhotos().catch(() => setLoading(false));
  }, [reloadPhotos, enabled]);

  const upload = useCallback(async (files) => {
    uploadMode ||= api('/admin/upload-mode').then((r) => r.mode).catch(() => 'local');
    const res = (await uploadMode) === 'blob' ? await uploadToBlob(files) : await uploadLocal(files);
    setPhotos((list) => [...res.created, ...list]);
    return res;
  }, []);

  const byId = useMemo(() => Object.fromEntries(photos.map((p) => [p.id, p])), [photos]);
  const value = useMemo(() => ({ photos, byId, loading, reloadPhotos, upload, setPhotos }), [photos, byId, loading, reloadPhotos, upload]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAdminData = () => useContext(Ctx);

// Attach photo objects to raw placements for previews.
export function withPhotos(items, byId) {
  return (items || []).map((it) => ({ ...it, photo: byId[it.photoId] })).filter((it) => it.photo);
}

export const stripPhoto = (it) => {
  // eslint-disable-next-line no-unused-vars
  const { photo, ...rest } = it;
  return rest;
};
