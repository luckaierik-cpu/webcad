import { useSyncExternalStore } from 'react';
import type { Store } from '../app/store';

/** Subscribes to a slice of the store; the component re-renders only when the slice changes (Object.is). */
export function useStore<T extends object, R>(store: Store<T>, selector: (s: T) => R): R {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()));
}
