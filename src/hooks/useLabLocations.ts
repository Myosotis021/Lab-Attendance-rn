import { useState, useEffect, useCallback } from 'react';
import { LabLocation } from '../types/models';
import {
  listenLabLocations,
  seedLabLocationsIfEmpty,
} from '../services/labLocationService';
import { PREDEFINED_LABS } from '../data/labLocations';
import { useAuth } from '../context/AuthContext';

const buildFallbackLabs = (): LabLocation[] =>
  PREDEFINED_LABS.map((s) => ({
    ...s,
    createdBy: 'official_seed',
    updatedAt: null,
  }));

export function useLabLocations() {
  let uid: string | undefined;
  let role: string | undefined;
  try {
    const authCtx = useAuth();
    uid = authCtx.user?.uid;
    role = authCtx.profile?.role;
  } catch {
    // standalone fallback
  }

  const [labs, setLabs] = useState<LabLocation[]>(buildFallbackLabs());
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      return;
    }

    let isMounted = true;

    // Seed lab bawaan hanya jika belum ada & user adalah staff (Asisten/Aslab)
    if (role === 'asisten' || role === 'aslab') {
      seedLabLocationsIfEmpty().catch(() => {});
    }

    const unsubscribe = listenLabLocations(
      (updatedLabs) => {
        if (!isMounted) return;
        if (updatedLabs.length === 0) {
          setLabs(buildFallbackLabs());
        } else {
          setLabs(updatedLabs);
        }
        setLoading(false);
        setError(null);
      },
      (err) => {
        if (!isMounted) return;
        console.warn('listenLabLocations error, using fallback:', err);
        setLabs(buildFallbackLabs());
        setLoading(false);
      }
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [uid, role]);

  const refresh = useCallback(() => {
    setLoading(true);
  }, []);

  return {
    labs,
    loading: Boolean(uid) && loading,
    error,
    refresh,
  };
}

export default useLabLocations;
