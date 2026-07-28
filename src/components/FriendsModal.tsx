import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { db } from '../firebase';
import { collection, query, where, getDocs, addDoc, onSnapshot, deleteDoc, doc, updateDoc, serverTimestamp, arrayUnion } from 'firebase/firestore';
import { useAppStore } from '../store';
import { User } from '../types';
import { toast } from 'sonner';
import { X, Search, UserPlus, Users, UserCheck, Clock } from 'lucide-react';
import PinInput from './PinInput';

interface FriendsModalProps {
  onClose: () => void;
}

export default function FriendsModal({ onClose }: FriendsModalProps) {
  const { t } = useTranslation();
  const { currentUser } = useAppStore();
  const [activeTab, setActiveTab] = useState<'search' | 'requests' | 'friends'>('search');
  
  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  
  // Requests
  const [incomingRequests, setIncomingRequests] = useState<any[]>([]);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  
  // Friends
  const [friendsList, setFriendsList] = useState<User[]>([]);

  useEffect(() => {
    if (!currentUser) return;
    
    // Listen to incoming requests
    const q = query(
      collection(db, 'friend_requests'),
      where('receiverId', '==', currentUser.uid)
    );
    
    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const requests: any[] = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        requests.push({ id: docSnap.id, ...data });
      }
      setIncomingRequests(requests);
    });

    return () => unsubscribe();
  }, [currentUser]);
  
  useEffect(() => {
    if (!currentUser?.friends || currentUser.friends.length === 0) {
      setFriendsList([]);
      return;
    }
    
    const chunks = [];
    for (let i = 0; i < currentUser.friends.length; i += 10) {
      chunks.push(currentUser.friends.slice(i, i + 10));
    }
    
    const unsubscribes: any[] = [];
    let allFriends: Record<string, User> = {};

    chunks.forEach(chunk => {
      const q = query(collection(db, 'users'), where('uid', 'in', chunk));
      const unsub = onSnapshot(q, (snapshot) => {
        snapshot.forEach(docSnap => {
          allFriends[docSnap.id] = docSnap.data() as User;
        });
        setFriendsList(Object.values(allFriends));
      });
      unsubscribes.push(unsub);
    });
    
    return () => {
      unsubscribes.forEach(unsub => unsub());
    };
  }, [currentUser?.friends]);

  const handleSearch = async () => {
    if (!searchQuery.trim() || !currentUser) return;
    setSearching(true);
    setSearchResults([]);
    
    try {
      // Search by pin15 or exact name
      const qPin = query(collection(db, 'users'), where('pin15', '==', searchQuery.trim()));
      const qName = query(collection(db, 'users'), where('name', '==', searchQuery.trim()));
      
      const [snapPin, snapName] = await Promise.all([getDocs(qPin), getDocs(qName)]);
      
      const resultsMap = new Map();
      snapPin.forEach(doc => resultsMap.set(doc.id, doc.data()));
      snapName.forEach(doc => resultsMap.set(doc.id, doc.data()));
      
      // Exclude self
      resultsMap.delete(currentUser.uid);
      
      setSearchResults(Array.from(resultsMap.values()));
    } catch (e: any) {
      toast.error('خطأ في البحث');
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (targetUser: User) => {
    if (!currentUser) return;
    
    try {
      // Check if already friends
      if (currentUser.friends?.includes(targetUser.uid)) {
        toast.error('أنتما أصدقاء بالفعل');
        return;
      }
      
      // Check if request already exists
      const q1 = query(collection(db, 'friend_requests'), where('senderId', '==', currentUser.uid), where('receiverId', '==', targetUser.uid));
      const snap1 = await getDocs(q1);
      if (!snap1.empty) {
        toast.info('تم إرسال الطلب مسبقاً');
        return;
      }
      
      await addDoc(collection(db, 'friend_requests'), {
        senderId: currentUser.uid,
        senderName: currentUser.name,
        receiverId: targetUser.uid,
        createdAt: serverTimestamp()
      });
      toast.success('تم إرسال طلب الصداقة');
    } catch (e: any) {
      toast.error('فشل الإرسال: ' + e.message);
    }
  };

  const handleAcceptRequest = async (request: any) => {
    if (!currentUser) return;
    setAcceptingId(request.id);
    try {
      // Add to each other's friends list
      await updateDoc(doc(db, 'users', currentUser.uid), {
        friends: arrayUnion(request.senderId)
      });
      
      await updateDoc(doc(db, 'users', request.senderId), {
        friends: arrayUnion(currentUser.uid)
      });
      
      // Delete request
      await deleteDoc(doc(db, 'friend_requests', request.id));
      toast.success('تم قبول الطلب بنجاح 🎉');
    } catch (e: any) {
      toast.error('خطأ: ' + e.message);
    } finally {
      setAcceptingId(null);
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    try {
      await deleteDoc(doc(db, 'friend_requests', requestId));
      toast.success('تم رفض الطلب');
    } catch (e: any) {
      toast.error('خطأ: ' + e.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-lg rounded-2xl shadow-2xl flex flex-col max-h-[85vh]">
        
        <div className="flex items-center justify-between p-6 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-500" />
            الأصدقاء
          </h2>
          <button onClick={onClose} className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex px-4 pt-4 gap-2">
          <button 
            onClick={() => setActiveTab('search')}
            className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors ${activeTab === 'search' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
          >
            <Search className="w-4 h-4" /> بحث
          </button>
          <button 
            onClick={() => setActiveTab('requests')}
            className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors relative ${activeTab === 'requests' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
          >
            <Clock className="w-4 h-4" /> الطلبات
            {incomingRequests.length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center">
                {incomingRequests.length}
              </span>
            )}
          </button>
          <button 
            onClick={() => setActiveTab('friends')}
            className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors ${activeTab === 'friends' ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
          >
            <UserCheck className="w-4 h-4" /> القائمة
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 min-h-[300px]">
          {activeTab === 'search' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                  ابحث بالاسم أو رمز PIN (15 رقم)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    placeholder="ابحث..."
                    className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-200 focus:border-blue-500 outline-none"
                  />
                  <button 
                    onClick={handleSearch}
                    disabled={searching}
                    className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white px-4 rounded-xl transition-colors"
                  >
                    <Search className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-3">
                {searching ? (
                  <p className="text-center text-slate-500">جاري البحث...</p>
                ) : searchResults.length > 0 ? (
                  searchResults.map(user => (
                    <div key={user.uid} className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700/50">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{user.name}</p>
                        <p className="text-xs text-slate-500 font-mono tracking-widest">{user.pin15}</p>
                      </div>
                      <button 
                        onClick={() => handleSendRequest(user)}
                        className="p-2 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg hover:bg-blue-200 dark:hover:bg-blue-800/50 transition-colors"
                        title="إرسال طلب صداقة"
                      >
                        <UserPlus className="w-5 h-5" />
                      </button>
                    </div>
                  ))
                ) : (
                  searchQuery && <p className="text-center text-slate-500">لا توجد نتائج</p>
                )}
              </div>
            </div>
          )}

          {activeTab === 'requests' && (
            <div className="flex flex-col gap-3">
              {incomingRequests.length > 0 ? (
                incomingRequests.map(req => (
                  <div key={req.id} className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700/50">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{req.senderName}</p>
                      <p className="text-xs text-slate-500">أرسل لك طلب صداقة</p>
                    </div>
                    <div className="flex gap-2">
                      <button 
                        onClick={() => handleAcceptRequest(req)}
                        disabled={acceptingId === req.id}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center min-w-[70px]"
                      >
                        {acceptingId === req.id ? (
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : 'قبول'}
                      </button>
                      <button 
                        onClick={() => handleRejectRequest(req.id)}
                        disabled={acceptingId === req.id}
                        className="px-4 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 disabled:opacity-50 text-slate-700 dark:text-slate-300 text-sm font-medium rounded-lg transition-colors"
                      >
                        رفض
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 py-10 gap-3">
                  <UserCheck className="w-12 h-12 opacity-20" />
                  <p>لا توجد طلبات صداقة</p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'friends' && (
            <div className="flex flex-col gap-3">
              {friendsList.length > 0 ? (
                friendsList.map(user => (
                  <div key={user.uid} className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700/50">
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold">
                          {user.name.charAt(0).toUpperCase()}
                        </div>
                        {user.isOnline && (
                          <div className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-slate-50 dark:border-slate-800"></div>
                        )}
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{user.name}</p>
                        <p className="text-xs text-slate-500 font-mono tracking-widest mb-1">{user.pin15}</p>
                        <p className={`text-xs font-medium ${user.isOnline ? 'text-emerald-500' : 'text-slate-500'}`}>
                          {user.isOnline ? 'متصل' : 'غير متصل'}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 py-10 gap-3">
                  <Users className="w-12 h-12 opacity-20" />
                  <p>ليس لديك أصدقاء بعد</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
