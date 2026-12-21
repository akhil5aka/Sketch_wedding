/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';

const Ctx = createContext(null);

export function AdminDataProvider({ children }) {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);

  const reloadPhotos = useCallback(async () => {
    const list = await api('/admin/photos');
    setPhotos(list);
    setLoading(false);
    return list;
  }, []);

  useEffect(() => {
    reloadPhotos().catch(() => setLoading(false));
  }, [reloadPhotos]);

  const upload = useCallback(async (files) => {
    const form = new FormData();
    for (const f of files) form.append('files', f);
    const res = await api('/admin/photos', { method: 'POST', form });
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
