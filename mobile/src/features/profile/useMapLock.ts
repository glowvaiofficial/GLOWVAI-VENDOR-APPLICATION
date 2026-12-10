import { useEffect, useState } from 'react';
import { isMapLocked, subscribeMapLock } from './mapView';

/** True while a finger is on an interactive map: the parent ScrollView turns its own scrolling off so the map can pan. */
export function useMapLock(): boolean {
  const [locked, setLocked] = useState(isMapLocked());
  useEffect(() => subscribeMapLock(setLocked), []);
  return locked;
}
