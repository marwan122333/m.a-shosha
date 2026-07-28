import { create } from 'zustand';
import { User } from './types';

interface AppState {
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
  language: 'en' | 'ar';
  setLanguage: (lang: 'en' | 'ar') => void;
  activeChatId: string | null;
  setActiveChatId: (id: string | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  currentUser: null,
  setCurrentUser: (user) => set({ currentUser: user }),
  theme: 'dark',
  toggleTheme: () => set((state) => ({ theme: state.theme === 'light' ? 'dark' : 'light' })),
  setTheme: (theme) => set({ theme }),
  language: 'ar',
  setLanguage: (lang) => set({ language: lang }),
  activeChatId: null, // null means global chat
  setActiveChatId: (id) => set({ activeChatId: id }),
}));
