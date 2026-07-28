export interface User {
  uid: string;
  name: string;
  pin15: string;
  isOnline: boolean;
  language: string;
  createdAt: number;
  updatedAt: number;
  friends?: string[];
  friendRequests?: string[];
  fcmTokens?: string[];
}

export interface GlobalMessage {
  id?: string;
  text: string;
  senderId: string;
  senderName: string;
  senderPin: string;
  visibility: 'public';
  createdAt: number;
}

export interface Chat {
  id?: string;
  type: 'private' | 'group';
  name?: string;
  participants: string[];
  lastMessage?: string;
  lastMessageAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Message {
  id?: string;
  chatId: string;
  text: string;
  senderId: string;
  mediaUrl?: string;
  type: 'text' | 'image' | 'audio' | 'video';
  participants: string[];
  createdAt: number;
}
