import React, { useState, useEffect } from 'react';
import { ShieldAlert, Users, Fingerprint, CheckCircle2 } from 'lucide-react';
import { useAppStore } from '../store';
import { toast } from 'sonner';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';

export default function WelcomeModal() {
  const { currentUser } = useAppStore();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (currentUser) {
      const hasSeen = localStorage.getItem('hasSeenWelcome');
      if (!hasSeen) {
        setIsOpen(true);
      }
    }
  }, [currentUser]);

  const handleClose = () => {
    localStorage.setItem('hasSeenWelcome', 'true');
    setIsOpen(false);
  };

  const copyPin = () => {
    if (currentUser) {
      navigator.clipboard.writeText(currentUser.pin15);
      toast.success('تم نسخ رمز PIN بنجاح!');
    }
  };

  if (!isOpen || !currentUser) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-3xl p-8 shadow-2xl flex flex-col items-center text-center">
        <div className="w-16 h-16 bg-blue-600/20 text-blue-500 rounded-2xl flex items-center justify-center mb-6">
          <ShieldAlert className="w-8 h-8" />
        </div>
        
        <h2 className="text-2xl font-bold text-white mb-2">مرحباً بك في التطبيق!</h2>
        <p className="text-slate-400 mb-8 leading-relaxed">
          نحن نهتم بخصوصيتك. لذلك، لا نستخدم أرقام الهواتف أو البريد الإلكتروني للبحث عن الأشخاص.
        </p>

        <div className="bg-slate-800/50 border border-slate-700/50 rounded-2xl p-5 w-full mb-6 relative">
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-blue-600 text-white text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wider">
            الرمز الخاص بك
          </div>
          <p className="font-mono text-2xl tracking-widest text-blue-400 mb-3">{currentUser.pin15}</p>
          <button 
            onClick={copyPin}
            className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition-colors text-sm font-medium flex items-center justify-center gap-2"
          >
            <Fingerprint className="w-4 h-4" /> انسخ الرمز وشاركه مع أصدقائك
          </button>
        </div>

        <div className="space-y-4 mb-8 w-full text-start">
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h4 className="text-white font-medium mb-1">كيف أضيف الأصدقاء؟</h4>
              <p className="text-sm text-slate-400">انقر على أيقونة "الأصدقاء" في القائمة الجانبية وابحث عنهم باستخدام رمز الـ 15 رقم الخاص بهم.</p>
            </div>
          </div>
        </div>

        <button 
          onClick={handleClose}
          className="w-full py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold transition-colors shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2"
        >
          <CheckCircle2 className="w-5 h-5" /> فهمت، لنبدأ
        </button>
      </div>
    </div>
  );
}
