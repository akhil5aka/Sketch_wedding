import { createContext, useContext } from 'react';
import { useApi } from '../../lib/api';

const SiteContext = createContext({ settings: {}, sections: {}, loading: true });

export function SiteProvider({ children }) {
  const { data, loading, error } = useApi('/site');
  const value = { settings: data?.settings || {}, sections: data?.sections || {}, hasPackages: Boolean(data?.hasPackages), hasReviews: Boolean(data?.hasReviews), locations: data?.locations || [], loading, error };
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSite = () => useContext(SiteContext);
