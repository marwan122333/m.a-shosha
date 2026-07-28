import React, { useEffect, useRef, useState } from 'react';
import { PhoneCall, Mic, MicOff, Volume2, VolumeX, Video, VideoOff, MonitorUp, PhoneOff } from 'lucide-react';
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
  const [isVideoEnabled, setIsVideoEnabled] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [duration, setDuration] = useState(0);

  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  const isCaller = currentUser?.uid === call.callerId;
  const handleAcceptCall = async () => {
    try {
      await updateDoc(doc(db, 'calls', call.id), { status: 'connected' });
    } catch (e) {
      toast.error('حدث خطأ أثناء قبول المكالمة');
    }
  };

  const isConnected = call.status === 'connected';

  // Timer
  useEffect(() => {
    let interval: any;
    if (isConnected) {
      interval = setInterval(() => {
        setDuration(prev => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isConnected]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  useEffect(() => {
    const setupWebRTC = async () => {
      if (!currentUser) return;
      
      toast.info('يرجى السماح باستخدام الكاميرا والميكروفون...', { duration: 4000 });

      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: ['stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }
        ]
      });
      pcRef.current = pc;

      remoteStreamRef.current = new MediaStream();
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
      }

      pc.ontrack = (event) => {
        event.streams[0].getTracks().forEach((track) => {
          remoteStreamRef.current?.addTrack(track);
        });
      };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        localStreamRef.current = stream;
        
        // Initially disable video
        stream.getVideoTracks().forEach(track => track.enabled = false);

        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }

        stream.getTracks().forEach(track => {
          if (pc.signalingState !== 'closed') {
            pc.addTrack(track, stream);
          }
        });
      } catch (error) {
        toast.error('تعذر الوصول إلى الكاميرا أو الميكروفون.');
        return;
      }

      const callDocRef = doc(db, 'calls', call.id);
      const offerCandidatesRef = collection(callDocRef, 'offerCandidates');
      const answerCandidatesRef = collection(callDocRef, 'answerCandidates');

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          addDoc(isCaller ? offerCandidatesRef : answerCandidatesRef, event.candidate.toJSON());
        }
      };

      if (isCaller) {
        // Create Offer
        const offerDescription = await pc.createOffer();
        await pc.setLocalDescription(offerDescription);

        await updateDoc(callDocRef, {
          offer: {
            type: offerDescription.type,
            sdp: offerDescription.sdp
          }
        });

        onSnapshot(callDocRef, (snapshot) => {
          const data = snapshot.data();
          if (pc.signalingState !== 'closed' && !pc.currentRemoteDescription && data?.answer) {
            const answerDescription = new RTCSessionDescription(data.answer);
            pc.setRemoteDescription(answerDescription);
          }
        });

        onSnapshot(answerCandidatesRef, (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            if (change.type === 'added') {
              const candidate = new RTCIceCandidate(change.doc.data());
              if (pc.signalingState !== 'closed') pc.addIceCandidate(candidate);
            }
          });
        });
      } else {
        // Create Answer
        onSnapshot(callDocRef, async (snapshot) => {
          const data = snapshot.data();
          if (pc.signalingState !== 'closed' && data?.offer && !pc.currentRemoteDescription) {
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

        onSnapshot(offerCandidatesRef, (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            if (change.type === 'added') {
              const candidate = new RTCIceCandidate(change.doc.data());
              if (pc.signalingState !== 'closed') pc.addIceCandidate(candidate);
            }
          });
        });
      }
    };

    if (call.status === 'connected' || isCaller) {
      setupWebRTC();
    }

    return () => {
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      pcRef.current?.close();
    };
  }, [call.id, isCaller, currentUser]);

  const toggleMute = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = !track.enabled;
      });
      setIsMuted(!isMuted);
    }
  };

  const toggleVideo = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach(track => {
        // If we are screen sharing, we might need to stop it to re-enable camera. For simplicity, just toggle video track enabled state.
        if (track.label.includes('screen')) {
           // It's a screen track, handled differently
        } else {
          track.enabled = !track.enabled;
          setIsVideoEnabled(track.enabled);
        }
      });
    }
  };

  const toggleScreenShare = async () => {
    try {
      if (isScreenSharing) {
        // Stop screen share, revert to camera
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        const videoTrack = stream.getVideoTracks()[0];
        
        const sender = pcRef.current?.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(videoTrack);
        }
        
        // Update local ref
        if (localStreamRef.current) {
          const oldVideoTrack = localStreamRef.current.getVideoTracks()[0];
          localStreamRef.current.removeTrack(oldVideoTrack);
          oldVideoTrack.stop();
          localStreamRef.current.addTrack(videoTrack);
          
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
          }
        }
        
        videoTrack.enabled = isVideoEnabled;
        setIsScreenSharing(false);
        
      } else {
        // Start screen share
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const screenTrack = stream.getVideoTracks()[0];
        
        // When user clicks "Stop sharing" on browser UI
        screenTrack.onended = () => {
          toggleScreenShare(); // revert
        };

        const sender = pcRef.current?.getSenders().find(s => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        }
        
        if (localStreamRef.current) {
          const oldVideoTrack = localStreamRef.current.getVideoTracks()[0];
          localStreamRef.current.removeTrack(oldVideoTrack);
          oldVideoTrack.stop();
          localStreamRef.current.addTrack(screenTrack);
          
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
          }
        }
        setIsScreenSharing(true);
        setIsVideoEnabled(true);
      }
    } catch (e) {
      console.error('Error sharing screen', e);
      toast.error('فشلت مشاركة الشاشة');
    }
  };

  const handleEndCall = async () => {
    try {
      if (call.status !== 'ended') {
        await updateDoc(doc(db, 'calls', call.id), { status: 'ended' });
      }
      onEndCall();
    } catch (e) {
      toast.error('حدث خطأ أثناء إنهاء المكالمة');
    }
  };

  return (
    <div className="absolute inset-0 z-40 bg-slate-950 flex flex-col items-center justify-between p-4 sm:p-8">
      
      {/* Remote Video / Status */}
      <div className="flex-1 w-full flex items-center justify-center relative overflow-hidden rounded-3xl bg-slate-900 border border-slate-800">
        <video 
          ref={remoteVideoRef} 
          autoPlay 
          playsInline 
          className="w-full h-full object-cover"
        />
        
        {/* Local Video Picture-in-Picture */}
        <div className="absolute bottom-4 right-4 w-24 h-32 sm:w-32 sm:h-48 bg-slate-800 rounded-xl overflow-hidden border-2 border-slate-700 shadow-2xl z-10">
          <video 
            ref={localVideoRef} 
            autoPlay 
            playsInline 
            muted 
            className="w-full h-full object-cover"
          />
        </div>

        {!isConnected && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/90 z-20">
            <div className="w-24 h-24 bg-blue-600/20 rounded-full flex items-center justify-center mb-6 animate-pulse">
              <PhoneCall className="w-10 h-10 text-blue-500" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">
              {isCaller ? 'جاري الاتصال...' : 'مكالمة واردة...'}
            </h2>
            <p className="text-slate-400 mb-8">يرجى الانتظار</p>
            
            {!isCaller && (
              <div className="flex gap-4">
                <button 
                  onClick={handleAcceptCall}
                  className="bg-emerald-500 hover:bg-emerald-600 text-white px-8 py-3 rounded-full shadow-lg font-medium transition-colors"
                >
                  رد
                </button>
                <button 
                  onClick={handleEndCall}
                  className="bg-red-500 hover:bg-red-600 text-white px-8 py-3 rounded-full shadow-lg font-medium transition-colors"
                >
                  رفض
                </button>
              </div>
            )}
            {isCaller && (
              <button 
                onClick={handleEndCall}
                className="bg-red-500 hover:bg-red-600 text-white px-8 py-3 rounded-full shadow-lg font-medium transition-colors"
              >
                إنهاء
              </button>
            )}
          </div>
        )}
      </div>

      {/* Timer */}
      {isConnected && (
        <div className="mt-6 mb-2 bg-slate-800/80 backdrop-blur-sm px-6 py-2 rounded-full border border-slate-700 text-slate-200 font-mono text-lg font-medium shadow-lg">
          {formatTime(duration)}
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center gap-4 mt-6 bg-slate-900/80 backdrop-blur-md p-4 rounded-2xl border border-slate-800 shadow-2xl">
        <button 
          onClick={toggleMute}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg ${isMuted ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
        >
          {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        <button 
          onClick={toggleVideo}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg ${!isVideoEnabled ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
        >
          {!isVideoEnabled ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
        </button>
        
        {isConnected && (
          <button 
            onClick={toggleScreenShare}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-all shadow-lg ${isScreenSharing ? 'bg-blue-600 text-white hover:bg-blue-500' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
          >
            <MonitorUp className="w-6 h-6" />
          </button>
        )}

        <button 
          onClick={handleEndCall}
          className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center text-white transition-all shadow-lg shadow-red-600/20 ml-4"
        >
          <PhoneOff className="w-7 h-7" />
        </button>
      </div>

    </div>
  );
}
