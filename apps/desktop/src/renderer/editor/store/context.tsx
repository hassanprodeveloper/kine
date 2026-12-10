import { createContext, useContext, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { EditorState, EditorStore } from './editor-store';

const Ctx = createContext<EditorStore | null>(null);

export function EditorStoreProvider({ store, children }: { store: EditorStore; children: ReactNode }) {
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useEditor<T>(selector: (s: EditorState) => T): T {
  const store = useContext(Ctx);
  if (store === null) throw new Error('useEditor outside EditorStoreProvider');
  return useStore(store, selector);
}

export function useEditorStore(): EditorStore {
  const store = useContext(Ctx);
  if (store === null) throw new Error('useEditorStore outside EditorStoreProvider');
  return store;
}
