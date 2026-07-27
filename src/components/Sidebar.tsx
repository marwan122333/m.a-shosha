import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, Plus, LogOut, Moon, Sun, Languages, Copy, Check, Users, MessageCircle, Search } from 'lucide-react';
import { useAppStore } from '../store';
import { auth, db } from '../firebase';
import { signOut } from 'firebase/auth';
import { collection, query, where, onSnapshot, getDocs, addDoc, serverTimestamp } from 'firebase/firestore';
import { Chat, User } from '../types';
import { toast } from 'sonner';

export default function Sidebar() {
  const { t } = useTranslation();
  const { currentUser, theme, toggleTheme, language, setLanguage, activeChatId, setActiveChatId } = useAppStore();
  const [copied, setCopied] = useState(false);
  const [chats, setChats] = useState<Chat[]>([]);
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatPins, setNewChatPins] = useState('');
  const [groupName, setGroupName] = useState('');
  
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    
    const q = query(
      collection(db, 'chats'),
      where('participants', 'array-contains', currentUser.uid)
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const chatsData: Chat[] = [];
      snapshot.forEach((doc) => {
        chatsData.push({ id: doc.id, ...doc.data() } as Chat);
      });
      // Sort on client
      chatsData.sort((a, b) => b.updatedAt - a.updatedAt);
      setChats(chatsData);
    });
    
    return () => unsubscribe();
  }, [currentUser]);

  useEffect(() => {
    const searchUsers = async () => {
      if (!searchQuery.trim()) {
        setSearchResults([]);
        return;
      }
      setIsSearching(true);
      try {
        const usersRef = collection(db, 'users');
        let q;
        if (/^\d+$/.test(searchQuery)) {
          // Search by PIN
          q = query(usersRef, where('pin15', '>=', searchQuery), where('pin15', '<=', searchQuery + '\uf8ff'));
        } else {
          // Search by name
          q = query(usersRef, where('name', '>=', searchQuery), where('name', '<=', searchQuery + '\uf8ff'));
        }
        const snapshot = await getDocs(q);
        const results: User[] = [];
        snapshot.forEach(doc => {
          if (doc.id !== currentUser?.uid) {
            results.push(doc.data() as User);
          }
        });
        setSearchResults(results);
      } catch (error) {
        console.error("Search error:", error);
      } finally {
        setIsSearching(false);
      }
    };

    const debounce = setTimeout(searchUsers, 500);
    return () => clearTimeout(debounce);
  }, [searchQuery, currentUser]);

  const handleStartChatWithUser = async (user: User) => {
    // Check if private chat already exists
    const existingChat = chats.find(c => 
      c.type === 'private' && 
      c.participants.includes(user.uid) && 
      c.participants.includes(currentUser!.uid)
    );
    
    if (existingChat) {
      setActiveChatId(existingChat.id!);
      setSearchQuery('');
      return;
    }

    try {
      const chatData: any = {
        type: 'private',
        participants: [currentUser!.uid, user.uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        name: '',
        lastMessage: 'تم إنشاء المحادثة',
        lastMessageAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, 'chats'), chatData);
      setActiveChatId(docRef.id);
      setSearchQuery('');
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  const handleCopyPin = () => {
    if (currentUser) {
      navigator.clipboard.writeText(currentUser.pin15);
      setCopied(true);
      toast.success(t('pin_copied'));
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleLogout = () => {
    signOut(auth);
  };

  const toggleLanguage = () => {
    setLanguage(language === 'ar' ? 'en' : 'ar');
  };

  const handleCreateChat = async () => {
    if (!newChatPins.trim() || !currentUser) return;
    
    const pins = newChatPins.split(',').map(p => p.trim()).filter(p => p.length === 15);
    
    if (pins.length === 0) {
      toast.error('الرجاء إدخال أرقام صحيحة (15 خانة)');
      return;
    }

    try {
      // Find users by PIN
      const participantsIds: string[] = [currentUser.uid];
      
      for (const pin of pins) {
        if (pin === currentUser.pin15) continue; // Skip self
        const userQ = query(collection(db, 'users'), where('pin15', '==', pin));
        const userSnap = await getDocs(userQ);
        if (!userSnap.empty) {
          participantsIds.push(userSnap.docs[0].id);
        } else {
          toast.error(`لم يتم العثور على مستخدم بالرقم: ${pin}`);
        }
      }

      if (participantsIds.length === 1) {
        toast.error('لم يتم إضافة أي مستخدمين صالحين');
        return;
      }

      // Check if private chat already exists
      if (participantsIds.length === 2 && !groupName) {
        const existingChat = chats.find(c => 
          c.type === 'private' && 
          c.participants.includes(participantsIds[0]) && 
          c.participants.includes(participantsIds[1])
        );
        
        if (existingChat) {
          setActiveChatId(existingChat.id!);
          setShowNewChat(false);
          setNewChatPins('');
          setGroupName('');
          return;
        }
      }

      const isGroup = participantsIds.length > 2 || !!groupName;
      
      const chatData: any = {
        type: isGroup ? 'group' : 'private',
        participants: participantsIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        name: isGroup ? (groupName || 'مجموعة جديدة') : '',
        lastMessage: 'تم إنشاء المحادثة',
        lastMessageAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, 'chats'), chatData);
      
      toast.success('تم إنشاء المحادثة بنجاح');
      setActiveChatId(docRef.id);
      setShowNewChat(false);
      setNewChatPins('');
      setGroupName('');
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  return (
    <aside className="w-80 flex flex-col h-full bg-slate-900 border-e border-slate-800">
      {/* Header / Profile */}
      <div className="p-6 flex flex-col gap-4 border-b border-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-blue-900/20">
              <span className="text-white font-bold text-xl">{t('app_name').charAt(0)}</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white">{t('app_name')}</h1>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={toggleLanguage} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors">
              <Languages className="w-5 h-5" />
            </button>
            <button onClick={toggleTheme} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors">
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>
        </div>
        
        <div className="bg-slate-800/50 p-3 rounded-xl border border-slate-700/50 flex items-center justify-between mt-2">
          <div className="flex flex-col">
            <span className="text-[10px] uppercase tracking-widest text-slate-500 mb-1 font-semibold">معرف المستخدم (15 رقم)</span>
            <span className="font-mono text-sm text-blue-400 tracking-widest">{currentUser?.pin15}</span>
            <span className="text-xs mt-1 text-slate-300 font-medium truncate max-w-[140px]">{currentUser?.name}</span>
          </div>
          <button 
            onClick={handleCopyPin}
            className="p-2 bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Navigation list */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <div className="mb-4 relative">
          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-slate-500" />
          </div>
          <input
            type="text"
            placeholder="البحث برقم المستخدم أو الاسم..."
            className="w-full bg-slate-800 border border-slate-700 rounded-xl py-2 pr-10 pl-3 text-sm text-slate-200 placeholder-slate-500 focus:border-blue-500/50 focus:ring-0 outline-none transition-all"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {searchQuery.trim() && (
          <div className="mb-4">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-2 block mb-2">نتائج البحث</span>
            {isSearching ? (
              <div className="text-xs text-slate-500 px-2">جاري البحث...</div>
            ) : searchResults.length > 0 ? (
              searchResults.map(user => (
                <button
                  key={user.uid}
                  onClick={() => handleStartChatWithUser(user)}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-slate-300 hover:bg-slate-800 border border-transparent transition-all mb-1"
                >
                  <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-xs">
                    {user.name.charAt(0)}
                  </div>
                  <div className="flex-1 flex flex-col items-start truncate">
                    <span className="truncate w-full text-start font-medium text-sm">{user.name}</span>
                    <span className="text-[10px] text-slate-500 font-mono">#{user.pin15}</span>
                  </div>
                </button>
              ))
            ) : (
              <div className="text-xs text-slate-500 px-2">لا توجد نتائج</div>
            )}
            <div className="h-px bg-slate-800 my-4"></div>
          </div>
        )}

        <button
          onClick={() => setActiveChatId(null)}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${
            activeChatId === null 
              ? 'bg-blue-600/10 text-blue-400 border border-blue-600/20' 
              : 'text-slate-400 hover:bg-slate-800 border border-transparent'
          }`}
        >
          <Globe className="w-5 h-5" />
          <span className="font-medium">{t('global_chat')}</span>
        </button>

        <div className="pt-4 pb-2 px-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            المحادثات
          </span>
          <button 
            onClick={() => setShowNewChat(true)}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {chats.map(chat => (
          <button
            key={chat.id}
            onClick={() => setActiveChatId(chat.id!)}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${
              activeChatId === chat.id 
                ? 'bg-blue-600/10 text-blue-400 border border-blue-600/20' 
                : 'text-slate-400 hover:bg-slate-800 border border-transparent'
            }`}
          >
            {chat.type === 'group' ? <Users className="w-5 h-5" /> : <MessageCircle className="w-5 h-5" />}
            <div className="flex-1 flex flex-col items-start truncate">
              <span className="truncate w-full text-start font-medium">{chat.type === 'group' ? chat.name : 'محادثة خاصة'}</span>
              <span className="text-xs truncate w-full text-start opacity-70">{chat.lastMessage || '...'}</span>
            </div>
          </button>
        ))}
      </div>

      <div className="p-4 border-t border-slate-800">
        <button 
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 py-3 bg-red-500/10 text-red-500 rounded-xl border border-red-500/20 text-sm font-medium hover:bg-red-500/20 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          {t('logout')}
        </button>
      </div>

      {showNewChat && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <h3 className="text-xl font-bold mb-4 text-white">{t('new_chat')}</h3>
            
            <input
              type="text"
              className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 mb-4 text-slate-200 placeholder-slate-500 focus:border-blue-500/50 focus:ring-0 outline-none transition-all"
              placeholder={t('group_name') + ' (اختياري)'}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />

            <p className="text-xs uppercase tracking-widest text-slate-500 mb-2 font-semibold">
              {t('enter_pins_comma')}
            </p>
            <textarea
              className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 mb-4 resize-none h-24 text-slate-200 placeholder-slate-500 focus:border-blue-500/50 focus:ring-0 outline-none transition-all font-mono"
              placeholder="123456789012345, ..."
              value={newChatPins}
              onChange={(e) => setNewChatPins(e.target.value)}
            />
            <div className="flex items-center gap-3 justify-end mt-2">
              <button 
                onClick={() => setShowNewChat(false)}
                className="px-4 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                إلغاء
              </button>
              <button 
                onClick={handleCreateChat}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors shadow-lg shadow-blue-600/20"
              >
                {t('start_chat')}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
