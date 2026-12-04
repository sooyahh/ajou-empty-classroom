import { useEffect, useMemo, useState } from 'react';
import { loadStringList, saveStringList } from '../lib/localStore';

const FAVORITES_STORAGE_KEY = 'ajou_empty_favorites_v1';

/** 즐겨찾기한 강의실 목록. 브라우저에 저장해 다음 방문에도 남깁니다. */
export function useFavorites() {
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    loadStringList(FAVORITES_STORAGE_KEY),
  );

  // Persist favorites
  useEffect(() => {
    saveStringList(FAVORITES_STORAGE_KEY, favoriteIds);
  }, [favoriteIds]);

  const toggleFavorite = (roomId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(roomId) ? prev.filter((id) => id !== roomId) : [...prev, roomId],
    );
  };

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  return { favoriteIdSet, toggleFavorite };
}
