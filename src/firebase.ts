import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth();
export const storage = getStorage(app);
export const messaging = typeof window !== 'undefined' ? getMessaging(app) : null;

export const requestNotificationPermission = async (userId: string) => {
  if (!messaging) return;
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      const token = await getToken(messaging, {
        vapidKey: 'YOUR_VAPID_KEY_HERE_OR_OMIT_FOR_DEFAULT' // Usually we need a valid VAPID key for web push, but in this prototype we can try getting token directly or leave it empty if Firebase defaults work.
      });
      if (token) {
        const { doc, updateDoc, arrayUnion } = await import('firebase/firestore');
        await updateDoc(doc(db, 'users', userId), {
          fcmTokens: arrayUnion(token)
        });
      }
    }
  } catch (error) {
    console.error('Error requesting notification permission:', error);
  }
};
