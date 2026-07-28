import React, { useEffect, useRef, useState } from 'react';
import { PhoneCall, Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import { db } from '../firebase';
import { doc, updateDoc, onSnapshot, collection, addDoc } from 'firebase/firestore';
import { toast } from 'sonner';
import { useAppStore } from '../store';

interface CallScreenProps {
  call: any;
  onEndCall: () => void;
}

export default function CallScreen({ call, onEndCall }: CallScreenProps) {
  const { currentUser } = useAppStore();
  const [isMuted, setIsMuted] = useState(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);

  const isCaller = currentUser?.uid === call.callerId;

  useEffect(() => {
    const setupWebRTC = async () => {
      if (!currentUser) return;
      
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' }
        ]
      });
      pcRef.current = pc;

      // Get local audio
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        localStreamRef.current = stream;
        stream.getTracks().forEach(track => {
          if (pc.signalingState !== 'closed') {
            pc.addTrack(track, stream);
          }
        });
      } catch (error) {
        toast.error('لا يمكن الوصول إلى الميكروفون. تأكد من إعطاء الصلاحيات.');
        console.error('Error accessing media devices.', error);
        
        // Attempt to end the call since we can't participate
        try {
          await updateDoc(doc(db, 'calls', call.id), { status: 'ended' });
        } catch (e) {
          // ignore
        }
        onEndCall();
        return;
      }

      // Handle remote audio
      pc.ontrack = (event) => {
        if (!remoteStreamRef.current) {
          remoteStreamRef.current = new MediaStream();
        }
        remoteStreamRef.current.addTrack(event.track);
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStreamRef.current;
        }
      };

      const callDocRef = doc(db, 'calls', call.id);
      const offerCandidatesRef = collection(callDocRef, 'offerCandidates');
      const answerCandidatesRef = collection(callDocRef, 'answerCandidates');

      pc.onicecandidate = async (event) => {
        if (event.candidate) {
          const candidatesRef = isCaller ? offerCandidatesRef : answerCandidatesRef;
          await addDoc(candidatesRef, event.candidate.toJSON());
        }
      };

      if (isCaller) {
        // Caller creates offer
        const offerDescription = await pc.createOffer();
        await pc.setLocalDescription(offerDescription);

        await updateDoc(callDocRef, {
          offer: {
            type: offerDescription.type,
            sdp: offerDescription.sdp
          }
        });

        // Listen for answer
        onSnapshot(callDocRef, (snapshot) => {
          const data = snapshot.data();
          if (!pc.currentRemoteDescription && data?.answer) {
            const answerDescription = new RTCSessionDescription(data.answer);
            pc.setRemoteDescription(answerDescription);
          }
        });

        // Listen for remote ICE candidates
        onSnapshot(answerCandidatesRef, (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            if (change.type === 'added') {
              const candidate = new RTCIceCandidate(change.doc.data());
              pc.addIceCandidate(candidate);
            }
          });
        });
      } else {
        // Answerer answers the offer
        onSnapshot(callDocRef, async (snapshot) => {
          const data = snapshot.data();
          if (data?.offer && !pc.currentRemoteDescription) {
            const offerDescription = new RTCSessionDescription(data.offer);
            await pc.setRemoteDescription(offerDescription);

            const answerDescription = await pc.createAnswer();
            await pc.setLocalDescription(answerDescription);

            await updateDoc(callDocRef, {
              answer: {
                type: answerDescription.type,
                sdp: answerDescription.sdp
              }
            });
          }
        });

        // Listen for remote ICE candidates
        onSnapshot(offerCandidatesRef, (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            if (change.type === 'added') {
              const candidate = new RTCIceCandidate(change.doc.data());
              pc.addIceCandidate(candidate);
            }
          });
        });
      }
    };

    if (call.status === 'connected') {
      setupWebRTC();
    }

    return () => {
      localStreamRef.current?.getTracks().forEach(track => track.stop());
      pcRef.current?.close();
    };
  }, [call.status, isCaller, currentUser, call.id]);

  const toggleMute = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = !track.enabled;
      });
      setIsMuted(!isMuted);
    }
  };

  const handleEndCallClick = async () => {
    try {
      await updateDoc(doc(db, 'calls', call.id), { status: 'ended' });
    } catch (e) {
      console.error(e);
    }
    onEndCall();
  };

  return (
    <div className="absolute top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-4 w-80 animate-in fade-in slide-in-from-top-4">
      <audio ref={remoteAudioRef} autoPlay />
      
      <div className={`w-16 h-16 rounded-full flex items-center justify-center ${call.status === 'connected' ? 'bg-emerald-600/20' : 'bg-blue-600/20 animate-pulse'}`}>
        <PhoneCall className={`w-8 h-8 ${call.status === 'connected' ? 'text-emerald-500' : 'text-blue-500'}`} />
      </div>
      
      <div className="text-center">
        <h3 className="text-lg font-bold text-white">مكالمة صوتية</h3>
        <p className="text-sm text-slate-400">
          {call.status === 'ringing' 
            ? (isCaller ? 'جاري الاتصال...' : 'مكالمة واردة...') 
            : 'متصل - تشفير النظير للنظير نشط'}
        </p>
      </div>

      <div className="flex items-center gap-4 mt-2">
        {call.status === 'connected' && (
          <button 
            onClick={toggleMute} 
            className={`w-12 h-12 rounded-full flex items-center justify-center text-white transition-colors shadow-lg ${isMuted ? 'bg-slate-700 hover:bg-slate-600' : 'bg-slate-800 hover:bg-slate-700'}`}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>
        )}
        
        {call.status === 'ringing' && !isCaller && (
          <button 
            onClick={async () => {
              await updateDoc(doc(db, 'calls', call.id), { status: 'connected' });
            }} 
            className="w-12 h-12 rounded-full bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center text-white transition-colors shadow-lg shadow-emerald-900/20"
          >
            <PhoneCall className="w-5 h-5" />
          </button>
        )}
        
        <button 
          onClick={handleEndCallClick} 
          className="w-12 h-12 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center text-white transition-colors shadow-lg shadow-red-900/20"
        >
          <PhoneCall className="w-5 h-5 rotate-[135deg]" />
        </button>
      </div>
    </div>
  );
}
