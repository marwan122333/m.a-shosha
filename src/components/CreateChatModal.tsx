import React, { useState, useEffect } from 'react';
import { Users, User, Search, X, CheckCircle2, MessageCircle } from 'lucide-react';
import { useAppStore } from '../store';
import { db } from '../firebase';
import { collection, query, where, getDocs, addDoc, serverTimestamp, doc, updateDoc } from 'firebase/firestore';
import { toast } from 'sonner';

interface CreateChatModalProps {
  onClose: () => void;
  chats: any[];
}

export default function CreateChatModal({ onClose, chats }: CreateChatModalProps) {
  const { currentUser, setActiveChatId } = useAppStore();
  const [chatType, setChatType] = useState<'private' | 'group'>('private');
  const [friends, setFriends] = useState<any[]>([]);
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!currentUser?.friends || currentUser.friends.length === 0) return;
    const loadFriends = async () => {
      try {
        const chunks = [];
        for (let i = 0; i < currentUser.friends!.length; i += 10) {
          chunks.push(currentUser.friends!.slice(i, i + 10));
        }
        
        const friendsData: any[] = [];
        for (const chunk of chunks) {
          const q = query(collection(db, 'users'), where('uid', 'in', chunk));
          const snapshot = await getDocs(q);
          snapshot.forEach(doc => friendsData.push({ id: doc.id, ...doc.data() }));
        }
        setFriends(friendsData);
      } catch (e) {
        console.error(e);
      }
    };
    loadFriends();
  }, [currentUser]);

  const toggleFriend = (id: string) => {
    if (chatType === 'private') {
      setSelectedFriends([id]);
    } else {
      setSelectedFriends(prev => prev.includes(id) ? prev.filter(fid => fid !== id) : [...prev, id]);
    }
  };

  const handleCreate = async () => {
    if (!currentUser) return;
    if (selectedFriends.length === 0) {
      toast.error('الرجاء اختيار صديق على الأقل');
      return;
    }
    if (chatType === 'group' && !groupName.trim()) {
      toast.error('الرجاء إدخال اسم المجموعة');
      return;
    }

    setLoading(true);
    try {
      const participantsIds = [currentUser.uid, ...selectedFriends];

      // Check if private chat already exists
      if (chatType === 'private') {
        const existingChat = chats.find(c => 
          c.type === 'private' && 
          c.participants.includes(participantsIds[0]) && 
          c.participants.includes(participantsIds[1])
        );
        
        if (existingChat) {
          setActiveChatId(existingChat.id);
          onClose();
          return;
        }
      }

      const chatData: any = {
        type: chatType,
        participants: participantsIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        name: chatType === 'group' ? groupName : '',
        lastMessage: 'تم إنشاء المحادثة',
        lastMessageAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, 'chats'), chatData);
      
      await addDoc(collection(db, 'messages'), {
        chatId: docRef.id,
        text: 'تم إنشاء المحادثة بواسطة ' + currentUser.name,
        senderId: currentUser.uid,
        createdAt: serverTimestamp(),
        type: 'text',
        participants: participantsIds,
        mediaUrl: ''
      });

      setActiveChatId(docRef.id);
      toast.success('تم إنشاء المحادثة بنجاح');
      onClose();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  };

  const filteredFriends = friends.filter(f => f.name.toLowerCase().includes(search.toLowerCase()) || f.pin15.includes(search));

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 w-full max-w-lg rounded-3xl p-6 shadow-2xl flex flex-col h-[80vh]">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-white">محادثة جديدة</h2>
          <button onClick={onClose} className="p-2 bg-slate-800 rounded-full text-slate-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex bg-slate-800 p-1 rounded-xl mb-6">
          <button
            onClick={() => { setChatType('private'); setSelectedFriends([]); }}
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 ${chatType === 'private' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            <User className="w-4 h-4" /> محادثة خاصة
          </button>
          <button
            onClick={() => { setChatType('group'); setSelectedFriends([]); }}
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 ${chatType === 'group' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            <Users className="w-4 h-4" /> محادثة جماعية
          </button>
        </div>

        {chatType === 'group' && (
          <div className="mb-4">
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="اسم المجموعة..."
              className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-slate-200 placeholder-slate-500 focus:border-blue-500/50 outline-none"
            />
          </div>
        )}

        <div className="relative mb-4">
          <Search className="w-5 h-5 absolute left-3 top-3 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث في الأصدقاء..."
            className="w-full bg-slate-800 border border-slate-700 rounded-xl py-3 pl-10 pr-4 text-slate-200 placeholder-slate-500 focus:border-blue-500/50 outline-none"
          />
        </div>

        <div className="flex-1 overflow-y-auto min-h-0 space-y-2 custom-scrollbar pr-1">
          {friends.length === 0 ? (
            <div className="text-center text-slate-500 py-10">
              لا يوجد لديك أصدقاء بعد. ابدأ بإضافة أصدقاء أولاً.
            </div>
          ) : filteredFriends.length === 0 ? (
            <div className="text-center text-slate-500 py-10">
              لم يتم العثور على أصدقاء
            </div>
          ) : (
            filteredFriends.map(friend => (
              <button
                key={friend.id}
                onClick={() => toggleFriend(friend.id)}
                className={`w-full flex items-center justify-between p-3 rounded-xl border transition-colors ${selectedFriends.includes(friend.id) ? 'bg-blue-600/20 border-blue-500/50' : 'bg-slate-800/50 border-slate-700/50 hover:border-slate-600'}`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-slate-700 rounded-full flex items-center justify-center text-white font-bold">
                    {friend.name.charAt(0)}
                  </div>
                  <div className="text-right">
                    <p className="font-medium text-slate-200">{friend.name}</p>
                    <p className="text-xs text-slate-500 font-mono tracking-widest">{friend.pin15}</p>
                  </div>
                </div>
                {selectedFriends.includes(friend.id) && (
                  <CheckCircle2 className="w-5 h-5 text-blue-500" />
                )}
              </button>
            ))
          )}
        </div>

        <div className="pt-4 mt-4 border-t border-slate-800">
          <button
            onClick={handleCreate}
            disabled={loading || selectedFriends.length === 0 || (chatType === 'group' && !groupName.trim())}
            className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl font-bold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20"
          >
            {loading ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <><MessageCircle className="w-5 h-5" /> إنشاء</>}
          </button>
        </div>
      </div>
    </div>
  );
}
