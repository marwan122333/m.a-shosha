import { ReactNode } from 'react';
import Sidebar from './Sidebar';
import ChatArea from './ChatArea';
import { useAppStore } from '../store';

export default function Layout() {
  return (
    <div className="flex h-screen overflow-hidden bg-slate-950 text-slate-200 font-sans selection:bg-blue-500/30">
      <Sidebar />
      <main className="flex-1 flex flex-col min-w-0 bg-slate-950 relative overflow-hidden">
        <ChatArea />
      </main>
    </div>
  );
}
