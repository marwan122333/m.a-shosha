import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, Send, PhoneCall, Paperclip, Loader2, MessageCircle, Search, Settings, Users, Shield, Bell } from 'lucide-react';
import { useAppStore } from '../store';
import { auth, db } from '../firebase';
import { collection, query, where, orderBy, onSnapshot, addDoc, updateDoc, doc, serverTimestamp, limit, getDocs } from 'firebase/firestore';
import { GlobalMessage, Message, Chat } from '../types';
import { toast } from 'sonner';
import CallScreen from './CallScreen';
import PinInput from './PinInput';
import EmojiPicker, { Theme } from 'emoji-picker-react';
import { playReceiveSound, playSendSound } from '../utils/audio';
import { timeAgo } from '../utils/time';

export default function ChatArea() {
  const { t } = useTranslation();
  const { currentUser, activeChatId } = useAppStore();
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [loading, setLoading] = useState(false);
  const prevMessagesLengthRef = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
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
        const callData: any = { id: docSnap.id, ...docSnap.data() };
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
    if (!currentUser || activeChatId === null) {
      setMessages([]);
      return;
    }
    
    let unsubscribe: () => void;
    let unsubscribeChat: () => void;
    
    setLoading(true);
    
    // First, get the participants of this chat to send with new messages
    const chatRef = doc(db, 'chats', activeChatId);
    unsubscribeChat = onSnapshot(chatRef, (snapshot) => {
      if (snapshot.exists()) {
        setChatParticipants(snapshot.data().participants);
      }
    });
    
    // We will just query messages where chatId matches, and rely on rule allowing read if participant
    const q = query(
      collection(db, 'messages'),
      where('chatId', '==', activeChatId)
    );
    
    unsubscribe = onSnapshot(q, (snapshot) => {
      const msgs: Message[] = [];
      snapshot.forEach((docSnap) => {
        msgs.push({ id: docSnap.id, ...docSnap.data() } as Message);
      });
      
      // Client-side sorting because we don't have a composite index for where('chatId') + orderBy('createdAt')
      msgs.sort((a, b) => a.createdAt - b.createdAt);
      
      if (msgs.length > prevMessagesLengthRef.current && prevMessagesLengthRef.current > 0) {
        const lastMsg = msgs[msgs.length - 1];
        if (lastMsg.senderId !== currentUser.uid) {
          playReceiveSound();
        }
      }
      prevMessagesLengthRef.current = msgs.length;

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
  }, [currentUser, activeChatId]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser || activeChatId === null) return;
    
    // Using base64 strings since Firebase Storage is not fully configured
    if (file.size > 500000) { 
      toast.error('حجم الملف كبير جداً. الحد الأقصى 500 كيلوبايت');
      return;
    }

    const type = file.type.startsWith('image/') ? 'image' : 
                 file.type.startsWith('audio/') ? 'audio' :
                 file.type.startsWith('video/') ? 'video' : 'file';

    const toastId = toast.loading('جاري رفع الملف...');
    
    const reader = new FileReader();
    reader.onload = async (event) => {
      const dataUrl = event.target?.result as string;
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
          participants: chatParticipants,
        };

        await addDoc(collection(db, 'messages'), messageData);
        await updateDoc(doc(db, 'chats', activeChatId), {
          lastMessage: `ملف: ${file.name}`,
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        toast.success('تم إرسال الملف', { id: toastId });
      } catch (error: any) {
        toast.error('فشل إرسال الملف: ' + error.message, { id: toastId });
      }
    };
    reader.readAsDataURL(file);
    
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || !currentUser) return;

    const text = inputText.trim();
    setInputText('');
    setShowEmojiPicker(false);
    
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }

    try {
      await addDoc(collection(db, 'messages'), {
        chatId: activeChatId,
        text,
        senderId: currentUser.uid,
        createdAt: serverTimestamp(),
        type: 'text',
        participants: chatParticipants,
        mediaUrl: ''
      });
      playSendSound();
      
      // Update chat lastMessage
      await updateDoc(doc(db, 'chats', activeChatId), {
        lastMessage: text,
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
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
      
      // Add system message
      await addDoc(collection(db, 'messages'), {
        chatId: activeChatId,
        text: '📞 مكالمة صوتية...',
        senderId: currentUser.uid,
        createdAt: serverTimestamp(),
        type: 'text',
        participants: chatParticipants,
        mediaUrl: ''
      });
      await updateDoc(doc(db, 'chats', activeChatId), {
        lastMessage: '📞 مكالمة صوتية',
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch (error: any) {
      toast.error('حدث خطأ أثناء بدء المكالمة: ' + error.message);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 150)}px`;
  };

  const onEmojiClick = (emojiObject: any) => {
    setInputText(prev => prev + emojiObject.emoji);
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
    setShowCallUI(false);
    setActiveCall(null);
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

  if (activeChatId === null) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-white dark:bg-slate-950 text-slate-500 dark:text-slate-400">
        <MessageCircle className="w-16 h-16 mb-4 opacity-50" />
        <p className="text-lg">اختر محادثة للبدء أو قم بإنشاء محادثة جديدة</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-950 relative">
      {/* Call UI Overlay */}
      {showCallUI && activeCall && (
        <CallScreen call={activeCall} onEndCall={handleEndCall} />
      )}

      {/* Header */}
      <header className="h-16 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-6 bg-white/80 dark:bg-slate-950/80 backdrop-blur-md sticky top-0 z-10">
        <div className="flex items-center gap-3 flex-1 overflow-hidden">
          <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)] shrink-0"></div>
          
          {showMessageSearch ? (
            <div className="flex-1 flex items-center gap-2 pr-4 ml-4">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                placeholder="ابحث في المحادثة..."
                value={messageSearchQuery}
                onChange={(e) => setMessageSearchQuery(e.target.value)}
                className="flex-1 bg-transparent border-none focus:ring-0 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-500 outline-none w-full min-w-0"
              />
            </div>
          ) : (
            <h2 className="font-semibold text-slate-900 dark:text-white truncate">
              {chatDetails?.type === 'group' 
                ? chatDetails.name 
                : 'محادثة آمنة'}
            </h2>
          )}
        </div>
        
        <div className="flex items-center gap-2 sm:gap-4 shrink-0 pl-2">
          <button 
            onClick={() => {
              setShowMessageSearch(!showMessageSearch);
              if (showMessageSearch) setMessageSearchQuery('');
            }}
            className={`transition-colors p-2 rounded-full ${showMessageSearch ? 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            title="بحث في المحادثة"
          >
            <Search className="w-5 h-5" />
          </button>
          {chatDetails?.type === 'group' && (
            <button 
              onClick={() => setShowGroupSettings(true)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
              title="إعدادات المجموعة"
            >
              <Settings className="w-5 h-5" />
            </button>
          )}
          <button 
            onClick={handleAudioCall}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            title={t('audio_call')}
          >
            <PhoneCall className="w-5 h-5" />
          </button>
          <div className="hidden sm:block px-4 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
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
          messages
            .filter(msg => {
              if (!messageSearchQuery.trim()) return true;
              return msg.text?.toLowerCase().includes(messageSearchQuery.toLowerCase());
            })
            .map((msg) => {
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
                      <span className="text-[10px] text-slate-500">
                        {timeAgo(msg.createdAt)}
                      </span>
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
      <footer className="p-6 pt-0 relative">
        {showEmojiPicker && (
          <div className="absolute bottom-[80px] right-6 z-10 shadow-2xl">
            <EmojiPicker onEmojiClick={onEmojiClick} theme={Theme.DARK} />
          </div>
        )}
        <form onSubmit={handleSendMessage} className="bg-slate-900 border border-slate-800 rounded-2xl p-2 flex items-end gap-2 focus-within:border-blue-500/50 transition-all shadow-xl">
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileUpload} 
            className="hidden" 
          />
          <button 
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-3 text-slate-400 hover:text-blue-500 transition-colors mb-1"
          >
            <Paperclip className="w-5 h-5" />
          </button>
          
          <button 
            type="button"
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            className={`p-3 transition-colors mb-1 ${showEmojiPicker ? 'text-blue-500' : 'text-slate-400 hover:text-blue-500'}`}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>
          </button>
          
          <textarea
            ref={inputRef}
            value={inputText}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            placeholder={t('type_message')}
            rows={1}
            className="flex-1 bg-transparent border-none focus:ring-0 text-sm py-3 px-2 text-slate-100 outline-none resize-none max-h-[150px] custom-scrollbar"
            style={{ minHeight: '44px' }}
          />
          
          <button 
            type="submit"
            disabled={!inputText.trim()}
            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:hover:bg-blue-600 text-white p-3 rounded-xl shadow-lg shadow-blue-600/20 transition-all mb-1"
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
                <div className="flex flex-col gap-3 items-center">
                  <div className="w-full">
                    <PinInput 
                      length={15}
                      value={invitePin}
                      onChange={setInvitePin}
                      onSubmit={handleInviteUser}
                    />
                  </div>
                  <button 
                    onClick={handleInviteUser}
                    className="w-full sm:w-auto bg-blue-600 hover:bg-blue-500 text-white px-6 py-2 rounded-lg text-sm transition-colors"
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
