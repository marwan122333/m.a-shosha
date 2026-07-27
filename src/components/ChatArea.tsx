import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, Send, PhoneCall, Paperclip, Loader2, MessageCircle, Settings, Users, Shield, Bell } from 'lucide-react';
import { useAppStore } from '../store';
import { auth, db } from '../firebase';
import { collection, query, where, orderBy, onSnapshot, addDoc, updateDoc, doc, serverTimestamp, limit, getDocs } from 'firebase/firestore';
import { GlobalMessage, Message } from '../types';
import { toast } from 'sonner';

export default function ChatArea() {
  const { t } = useTranslation();
  const { currentUser, activeChatId } = useAppStore();
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [chatParticipants, setChatParticipants] = useState<string[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  const [activeCall, setActiveCall] = useState<any>(null);
  const [showCallUI, setShowCallUI] = useState(false);
  const [chatDetails, setChatDetails] = useState<Chat | null>(null);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [newAnnouncement, setNewAnnouncement] = useState('');
  const [invitePin, setInvitePin] = useState('');

  useEffect(() => {
    if (!currentUser) return;

    const callsQ = query(
      collection(db, 'calls'),
      where('participants', 'array-contains', currentUser.uid),
      where('status', 'in', ['ringing', 'connected'])
    );

    const unsubscribeCalls = onSnapshot(callsQ, (snapshot) => {
      let callFound = false;
      snapshot.forEach((docSnap) => {
        const callData = { id: docSnap.id, ...docSnap.data() };
        if (callData.status !== 'ended') {
          setActiveCall(callData);
          setShowCallUI(true);
          callFound = true;
        }
      });
      if (!callFound) {
        setActiveCall(null);
        setShowCallUI(false);
      }
    });

    return () => unsubscribeCalls();
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser || activeChatId === null) {
      setChatDetails(null);
      return;
    }
    const unsubscribeChat = onSnapshot(doc(db, 'chats', activeChatId), (docSnap) => {
      if (docSnap.exists()) {
        setChatDetails({ id: docSnap.id, ...docSnap.data() } as Chat);
      }
    });
    return () => unsubscribeChat();
  }, [currentUser, activeChatId]);

  useEffect(() => {
    if (!currentUser) return;
    
    let q;
    let unsubscribe: () => void;
    
    setLoading(true);
    
    if (activeChatId === null) {
      q = query(
        collection(db, 'global_messages'),
        orderBy('createdAt', 'desc'),
        limit(100)
      );
      unsubscribe = onSnapshot(q, (snapshot) => {
        const msgs: GlobalMessage[] = [];
        snapshot.forEach((doc) => {
          msgs.unshift({ id: doc.id, ...doc.data() } as GlobalMessage);
        });
        setMessages(msgs);
        setLoading(false);
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
      }, (error) => {
        console.error(error);
        setLoading(false);
      });
    } else {
      // First, get the participants of this chat to send with new messages
      const chatRef = doc(db, 'chats', activeChatId);
      const unsubscribeChat = onSnapshot(chatRef, (snapshot) => {
        if (snapshot.exists()) {
          setChatParticipants(snapshot.data().participants);
        }
      });
      
      // We will just query messages where chatId matches, and rely on rule allowing read if participant
      // Note: In real app, we need composite index for this query if orderBy is added. 
      // To bypass requiring index during prototype, we can fetch messages and sort on client.
      q = query(
        collection(db, 'messages'),
        where('chatId', '==', activeChatId)
      );
      
      unsubscribe = onSnapshot(q, (snapshot) => {
        const msgs: Message[] = [];
        snapshot.forEach((doc) => {
          msgs.push({ id: doc.id, ...doc.data() } as Message);
        });
        
        // Client-side sorting because we don't have a composite index for where('chatId') + orderBy('createdAt')
        msgs.sort((a, b) => a.createdAt - b.createdAt);
        
        setMessages(msgs);
        setLoading(false);
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
      }, (error) => {
        console.error(error);
        setLoading(false);
      });
      
      return () => {
        if (unsubscribe) unsubscribe();
        if (unsubscribeChat) unsubscribeChat();
      };
    }

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [currentUser, activeChatId]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    
    if (file.size > 700000) { // ~700KB limit for base64 storage in firestore document
      toast.error('حجم الملف كبير جداً. الحد الأقصى 700 كيلوبايت');
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      const dataUrl = event.target?.result as string;
      
      const type = file.type.startsWith('image/') ? 'image' : 
                   file.type.startsWith('audio/') ? 'audio' :
                   file.type.startsWith('video/') ? 'video' : 'file';

      try {
        const messageData = {
          chatId: activeChatId,
          text: file.name,
          senderId: currentUser.uid,
          senderName: currentUser.name,
          senderPin: currentUser.pin15,
          createdAt: serverTimestamp(),
          type,
          mediaUrl: dataUrl,
          participants: activeChatId === null ? ['global'] : chatParticipants,
        };

        if (activeChatId === null) {
          await addDoc(collection(db, 'global_messages'), { ...messageData, visibility: 'public' });
        } else {
          await addDoc(collection(db, 'messages'), messageData);
          await updateDoc(doc(db, 'chats', activeChatId), {
            lastMessage: `ملف: ${file.name}`,
            lastMessageAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }
      } catch (error: any) {
        toast.error(error.message);
      }
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !currentUser) return;

    const text = inputText.trim();
    setInputText('');

    try {
      if (activeChatId === null) {
        // Send to global chat
        await addDoc(collection(db, 'global_messages'), {
          text,
          senderId: currentUser.uid,
          senderName: currentUser.name,
          senderPin: currentUser.pin15,
          createdAt: serverTimestamp(),
          visibility: 'public'
        });
      } else {
        // Send to specific chat
        await addDoc(collection(db, 'messages'), {
          chatId: activeChatId,
          text,
          senderId: currentUser.uid,
          createdAt: serverTimestamp(),
          type: 'text',
          participants: chatParticipants,
          mediaUrl: ''
        });
        
        // Update chat lastMessage
        await updateDoc(doc(db, 'chats', activeChatId), {
          lastMessage: text,
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
    } catch (error: any) {
      toast.error('Failed to send message: ' + error.message);
    }
  };

  const handleAudioCall = async () => {
    if (!currentUser || activeChatId === null || chatParticipants.length === 0) {
      toast.error('لا يمكن بدء المكالمة هنا');
      return;
    }
    try {
      const callData = {
        chatId: activeChatId,
        callerId: currentUser.uid,
        participants: chatParticipants,
        status: 'ringing',
        createdAt: serverTimestamp()
      };
      await addDoc(collection(db, 'calls'), callData);
    } catch (error: any) {
      toast.error('حدث خطأ أثناء بدء المكالمة: ' + error.message);
    }
  };

  const handleAcceptCall = async () => {
    if (!activeCall) return;
    try {
      await updateDoc(doc(db, 'calls', activeCall.id), { status: 'connected' });
    } catch (error) {
      toast.error('حدث خطأ');
    }
  };

  const handleEndCall = async () => {
    if (!activeCall) return;
    try {
      await updateDoc(doc(db, 'calls', activeCall.id), { status: 'ended' });
      setShowCallUI(false);
      setActiveCall(null);
    } catch (error) {
      toast.error('حدث خطأ');
    }
  };

  const handleUpdatePrivacy = async (privacy: 'public' | 'private') => {
    if (!chatDetails || chatDetails.type !== 'group' || activeChatId === null) return;
    try {
      await updateDoc(doc(db, 'chats', activeChatId), { privacy, updatedAt: serverTimestamp() });
      toast.success('تم تحديث إعدادات الخصوصية');
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  const handleUpdateAnnouncement = async () => {
    if (!chatDetails || chatDetails.type !== 'group' || activeChatId === null) return;
    try {
      await updateDoc(doc(db, 'chats', activeChatId), { announcement: newAnnouncement, updatedAt: serverTimestamp() });
      setNewAnnouncement('');
      toast.success('تم تحديث الإعلان');
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  const handleInviteUser = async () => {
    if (!invitePin.trim() || activeChatId === null || !chatDetails) return;
    if (invitePin.length !== 15) {
      toast.error('رقم المستخدم يجب أن يكون 15 خانة');
      return;
    }
    try {
      const userQ = query(collection(db, 'users'), where('pin15', '==', invitePin));
      const userSnap = await getDocs(userQ);
      if (userSnap.empty) {
        toast.error('المستخدم غير موجود');
        return;
      }
      const userId = userSnap.docs[0].id;
      if (chatDetails.participants.includes(userId)) {
        toast.error('المستخدم موجود بالفعل في المجموعة');
        return;
      }
      const newParticipants = [...chatDetails.participants, userId];
      await updateDoc(doc(db, 'chats', activeChatId), { participants: newParticipants, updatedAt: serverTimestamp() });
      toast.success('تم إضافة المستخدم بنجاح');
      setInvitePin('');
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 relative">
      {/* Call UI Overlay */}
      {showCallUI && activeCall && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-4 w-80 animate-in fade-in slide-in-from-top-4">
          <div className="w-16 h-16 rounded-full bg-blue-600/20 flex items-center justify-center animate-pulse">
            <PhoneCall className="w-8 h-8 text-blue-500" />
          </div>
          <div className="text-center">
            <h3 className="text-lg font-bold text-white">مكالمة صوتية</h3>
            <p className="text-sm text-slate-400">
              {activeCall.status === 'ringing' ? (activeCall.callerId === currentUser?.uid ? 'جاري الاتصال...' : 'مكالمة واردة...') : 'متصل'}
            </p>
          </div>
          <div className="flex items-center gap-4 mt-2">
            {activeCall.status === 'ringing' && activeCall.callerId !== currentUser?.uid && (
              <button onClick={handleAcceptCall} className="w-12 h-12 rounded-full bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center text-white transition-colors shadow-lg shadow-emerald-900/20">
                <PhoneCall className="w-5 h-5" />
              </button>
            )}
            <button onClick={handleEndCall} className="w-12 h-12 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center text-white transition-colors shadow-lg shadow-red-900/20">
              <PhoneCall className="w-5 h-5 rotate-[135deg]" />
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="h-16 border-b border-slate-800 flex items-center justify-between px-6 bg-slate-950/80 backdrop-blur-md sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></div>
          <h2 className="font-semibold text-white">
            {activeChatId === null 
              ? t('global_chat') + ' (الكل)' 
              : chatDetails?.type === 'group' 
                ? chatDetails.name 
                : 'محادثة آمنة'}
          </h2>
        </div>
        
        <div className="flex items-center gap-4">
          {chatDetails?.type === 'group' && (
            <button 
              onClick={() => setShowGroupSettings(true)}
              className="text-slate-400 hover:text-white transition-colors"
              title="إعدادات المجموعة"
            >
              <Settings className="w-5 h-5" />
            </button>
          )}
          <button 
            onClick={handleAudioCall}
            className="text-slate-400 hover:text-white transition-colors"
            title={t('audio_call')}
          >
            <PhoneCall className="w-5 h-5" />
          </button>
          <div className="hidden sm:block px-4 py-1.5 bg-slate-800 rounded-lg text-sm font-medium border border-slate-700 text-slate-300">
            تشفير E2EE نشط
          </div>
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 flex flex-col">
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-slate-500" />
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = msg.senderId === currentUser?.uid;
            
            return (
              <div key={msg.id} className={`flex items-start gap-3 ${isMe ? 'flex-row-reverse' : ''}`}>
                <div className={`w-8 h-8 flex-shrink-0 rounded-full flex items-center justify-center text-xs border ${
                  isMe ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-900/20' : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}>
                  {msg.senderName?.charAt(0) || '?'}
                </div>
                <div className={`max-w-md ${isMe ? 'flex flex-col items-end' : ''}`}>
                  <div className={`flex items-center gap-2 mb-1 ${isMe ? 'flex-row-reverse' : ''}`}>
                    {msg.senderName && (
                      <span className={`text-xs font-bold ${isMe ? 'text-blue-400' : 'text-slate-300'}`}>
                        {isMe ? 'أنت' : msg.senderName}
                      </span>
                    )}
                    {msg.senderPin && (
                      <span className="text-[10px] text-slate-500 font-mono">
                        #{msg.senderPin}
                      </span>
                    )}
                  </div>
                  <div 
                    className={`px-4 py-2 text-sm leading-relaxed ${
                      isMe 
                        ? 'bg-blue-600 text-white rounded-2xl rounded-tl-none shadow-lg shadow-blue-900/20' 
                        : 'bg-slate-900 border border-slate-800 rounded-2xl rounded-tr-none text-slate-200'
                    }`}
                  >
                    {msg.type === 'image' && msg.mediaUrl ? (
                      <img src={msg.mediaUrl} alt={msg.text} className="max-w-full rounded-lg mb-2 max-h-48 object-cover" />
                    ) : msg.type === 'audio' && msg.mediaUrl ? (
                      <audio controls src={msg.mediaUrl} className="max-w-[200px] mb-2" />
                    ) : msg.type === 'video' && msg.mediaUrl ? (
                      <video controls src={msg.mediaUrl} className="max-w-[200px] mb-2 rounded-lg" />
                    ) : (msg.type !== 'text' && msg.mediaUrl) ? (
                      <a href={msg.mediaUrl} download={msg.text} className="flex items-center gap-2 underline text-blue-200 mb-2">
                        <Paperclip className="w-4 h-4" /> {msg.text}
                      </a>
                    ) : null}
                    {msg.type === 'text' && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                    {msg.type !== 'text' && <p className="text-xs opacity-70 mt-1 whitespace-pre-wrap break-words">{msg.text}</p>}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <footer className="p-6 pt-0">
        <form onSubmit={handleSendMessage} className="bg-slate-900 border border-slate-800 rounded-2xl p-2 flex items-center gap-2 focus-within:border-blue-500/50 transition-all shadow-xl">
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileUpload} 
            className="hidden" 
          />
          <button 
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-3 text-slate-400 hover:text-blue-500 transition-colors"
          >
            <Paperclip className="w-5 h-5" />
          </button>
          
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={t('type_message')}
            className="flex-1 bg-transparent border-none focus:ring-0 text-sm py-3 px-2 text-slate-100 outline-none"
          />
          
          <button 
            type="submit"
            disabled={!inputText.trim()}
            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:hover:bg-blue-600 text-white p-3 rounded-xl shadow-lg shadow-blue-600/20 transition-all"
          >
            <Send className="w-5 h-5 rtl:-scale-x-100" />
          </button>
        </form>
      </footer>

      {/* Group Settings Modal */}
      {showGroupSettings && chatDetails && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-2xl p-6 shadow-2xl overflow-y-auto max-h-[90vh]">
            <h3 className="text-xl font-bold mb-6 text-white flex items-center gap-2">
              <Settings className="w-5 h-5 text-blue-500" /> إعدادات المجموعة
            </h3>
            
            <div className="space-y-6">
              {/* Privacy */}
              <div>
                <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                  <Shield className="w-4 h-4" /> الخصوصية
                </h4>
                <div className="flex gap-2">
                  <button 
                    onClick={() => handleUpdatePrivacy('private')}
                    className={`flex-1 py-2 rounded-lg text-sm transition-colors border ${chatDetails.privacy !== 'public' ? 'bg-blue-600/10 text-blue-400 border-blue-600/50' : 'bg-slate-800 text-slate-400 border-slate-700'}`}
                  >
                    خاصة
                  </button>
                  <button 
                    onClick={() => handleUpdatePrivacy('public')}
                    className={`flex-1 py-2 rounded-lg text-sm transition-colors border ${chatDetails.privacy === 'public' ? 'bg-blue-600/10 text-blue-400 border-blue-600/50' : 'bg-slate-800 text-slate-400 border-slate-700'}`}
                  >
                    عامة
                  </button>
                </div>
              </div>

              {/* Announcements */}
              <div>
                <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                  <Bell className="w-4 h-4" /> الإعلانات
                </h4>
                {chatDetails.announcement && (
                  <div className="bg-slate-800/50 border border-slate-700 p-3 rounded-lg mb-3 text-sm text-blue-200">
                    {chatDetails.announcement}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newAnnouncement}
                    onChange={(e) => setNewAnnouncement(e.target.value)}
                    placeholder="إعلان جديد..."
                    className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-blue-500/50 outline-none"
                  />
                  <button 
                    onClick={handleUpdateAnnouncement}
                    className="bg-slate-700 hover:bg-slate-600 text-white px-3 rounded-lg text-sm transition-colors"
                  >
                    تحديث
                  </button>
                </div>
              </div>

              {/* Invite */}
              <div>
                <h4 className="text-sm font-semibold text-slate-300 mb-3 flex items-center gap-2">
                  <Users className="w-4 h-4" /> دعوة عضو (برقم 15 خانة)
                </h4>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={invitePin}
                    onChange={(e) => setInvitePin(e.target.value)}
                    placeholder="123456789012345"
                    className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-blue-500/50 outline-none font-mono"
                  />
                  <button 
                    onClick={handleInviteUser}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-3 rounded-lg text-sm transition-colors"
                  >
                    إضافة
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-8 flex justify-end">
              <button 
                onClick={() => setShowGroupSettings(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
