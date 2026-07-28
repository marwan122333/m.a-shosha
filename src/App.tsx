import { useEffect, useState } from 'react';
import { auth, db, requestNotificationPermission, messaging } from './firebase';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { onMessage } from 'firebase/messaging';
import { useAppStore } from './store';
import { User } from './types';
import { generateRandomPin15 } from './utils';
import { Toaster, toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import Layout from './components/Layout';
import WelcomeModal from './components/WelcomeModal';
import './i18n';
import { MessageSquare, LogIn, Loader2 } from 'lucide-react';

export default function App() {
  const { currentUser, setCurrentUser, theme, language, setLanguage } = useAppStore();
  const [loading, setLoading] = useState(true);
  const { t, i18n } = useTranslation();

  useEffect(() => {
    i18n.changeLanguage(language);
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }, [language, i18n]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        // Fetch or create user document
        const userRef = doc(db, 'users', firebaseUser.uid);
        const userSnap = await getDoc(userRef);
        
        let userData: User;
        if (userSnap.exists()) {
          userData = userSnap.data() as User;
          setCurrentUser(userData);
          // Update online status
          await updateDoc(userRef, {
            isOnline: true,
            updatedAt: serverTimestamp()
          });
        } else {
          const pin15 = generateRandomPin15();
          userData = {
            uid: firebaseUser.uid,
            name: firebaseUser.displayName || 'مستخدم جديد',
            pin15,
            isOnline: true,
            language: language,
            createdAt: Date.now(), // Fallback for local state
            updatedAt: Date.now(),
          };
          
          await setDoc(userRef, {
            ...userData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          
          setCurrentUser(userData);
        }
        
        // Request FCM permissions
        requestNotificationPermission(firebaseUser.uid);
        
        if (messaging) {
          onMessage(messaging, (payload) => {
            toast.info(payload.notification?.title + '\n' + payload.notification?.body);
          });
        }
        
      } else {
        if (currentUser) {
          const userRef = doc(db, 'users', currentUser.uid);
          updateDoc(userRef, { isOnline: false, updatedAt: serverTimestamp() }).catch(console.error);
        }
        setCurrentUser(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      if (error.code === 'auth/unauthorized-domain') {
        toast.error('لم يتم تفويض هذا النطاق. يرجى إضافة connection-27.vercel.app إلى النطاقات المعتمدة في Firebase Console.', { duration: 10000 });
      } else {
        toast.error(error.message);
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 selection:bg-blue-500/30">
        <div className="w-full max-w-md bg-slate-900 rounded-2xl shadow-xl p-8 text-center space-y-6 border border-slate-800">
          <div className="w-16 h-16 bg-gradient-to-tr from-blue-600 to-indigo-500 rounded-2xl flex items-center justify-center mx-auto shadow-lg shadow-blue-900/20">
            <MessageSquare className="w-8 h-8 text-white" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-white mb-2">{t('app_name')}</h1>
            <p className="text-slate-400 text-sm">
              مرحباً بك في منصة التواصل المشفرة والآمنة
            </p>
          </div>
          
          <button
            onClick={handleLogin}
            className="w-full flex items-center justify-center gap-3 bg-blue-600 hover:bg-blue-500 text-white font-medium py-3 px-4 rounded-xl transition-colors shadow-lg shadow-blue-600/20"
          >
            <LogIn className="w-5 h-5" />
            {t('login_with_google')}
          </button>
        </div>
        <Toaster position="top-center" theme={theme} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans selection:bg-blue-500/30">
      <Layout />
      <WelcomeModal />
      <Toaster position="top-center" theme={theme} richColors />
    </div>
  );
}
