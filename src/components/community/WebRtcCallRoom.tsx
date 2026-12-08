import React, { useEffect, useRef, useState } from 'react';
import {
  PhoneCall,
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  Users,
  AlertTriangle
} from 'lucide-react';
import {
  CallParticipantRecord,
  ChatGroupRecord,
  PublicProfile,
  consumeWebRtcSignal,
  countLiveCallParticipants,
  formatFriendlyError,
  getLiveCallUids,
  heartbeatGroupCallSlot,
  joinGroupCallSlotAtomic,
  leaveGroupCallSlotAtomic,
  sendWebRtcSignal,
  subscribeCallParticipants,
  subscribeIncomingWebRtcSignals,
  updateCallParticipantMediaState
} from '../../services/communityService';
import { MAX_GROUP_CALL_PARTICIPANTS } from '../../shared/cultivationSystem';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';

interface WebRtcCallRoomProps {
  group: ChatGroupRecord;
  myProfile: PublicProfile;
  isVerifiedAdmin?: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' }
  ]
};

function RemoteMediaTile({
  participant,
  stream,
  streamVersion,
  isSelf
}: {
  participant: CallParticipantRecord;
  stream: MediaStream | null;
  streamVersion: number;
  isSelf: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasLiveVideo =
    participant.videoEnabled &&
    Boolean(stream && stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled));

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream && !isSelf) {
      el.play().catch(() => {});
    }
  }, [stream, streamVersion, isSelf, participant.videoEnabled, participant.audioEnabled]);

  return (
    <div className="relative bg-gray-100 border border-gray-200 rounded-xl overflow-hidden min-h-[180px] flex flex-col items-center justify-center p-3 shadow-xs">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isSelf}
        className={
          hasLiveVideo
            ? 'absolute inset-0 w-full h-full object-cover'
            : 'absolute w-px h-px opacity-0 pointer-events-none'
        }
      />

      {hasLiveVideo && (
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/15 pointer-events-none" />
      )}

      {!hasLiveVideo && (
        <div className="relative z-10 flex flex-col items-center gap-2 py-2">
          <LuxuryAvatarFrame
            avatarUrl={participant.avatarUrl}
            username={participant.username}
            frameId={participant.equippedFrame}
            size="md"
            isDaoSovereign={participant.isDaoSovereign}
          />
        </div>
      )}

      <div className="relative z-10 mt-auto w-full flex items-center justify-between gap-2 pt-2">
        <div className="min-w-0">
          <div
            className={`text-xs font-semibold truncate flex items-center gap-1.5 ${
              hasLiveVideo ? 'text-white' : 'text-gray-900'
            }`}
          >
            <span>{participant.username}</span>
            {isSelf && (
              <span className={`text-[11px] ${hasLiveVideo ? 'text-gray-200' : 'text-gray-500'}`}>
                (Anda)
              </span>
            )}
          </div>
          <div
            className={`text-[11px] tabular-nums ${
              hasLiveVideo ? 'text-gray-200' : 'text-gray-600'
            }`}
          >
            {participant.isDaoSovereign ? 'Lv. 99999 · DAO SURGAWI' : `Lv. ${participant.level}`}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`p-1.5 rounded-lg border ${
              participant.audioEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-red-200 bg-red-50 text-red-600'
            }`}
            title={participant.audioEnabled ? 'Mikrofon Aktif' : 'Mikrofon Dibisukan'}
          >
            {participant.audioEnabled ? <Mic className="size-3.5" /> : <MicOff className="size-3.5" />}
          </span>
          <span
            className={`p-1.5 rounded-lg border ${
              participant.videoEnabled
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-gray-200 bg-white text-gray-400'
            }`}
            title={participant.videoEnabled ? 'Kamera Aktif' : 'Kamera Mati'}
          >
            {participant.videoEnabled ? <Video className="size-3.5" /> : <VideoOff className="size-3.5" />}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function WebRtcCallRoom({
  group,
  myProfile,
  isVerifiedAdmin = false
}: WebRtcCallRoomProps) {
  const [participants, setParticipants] = useState<CallParticipantRecord[]>([]);
  const [inCall, setInCall] = useState(false);
  const [joining, setJoining] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [streamVersion, setStreamVersion] = useState(0);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const inCallRef = useRef(false);
  inCallRef.current = inCall;

  const groupId = group.id;
  const myUid = myProfile.uid;

  useEffect(() => {
    const unsub = subscribeCallParticipants(groupId, setParticipants);
    return () => unsub();
  }, [groupId]);

  const closePeerConnection = (remoteUid: string) => {
    const pc = peersRef.current.get(remoteUid);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peersRef.current.delete(remoteUid);
    }
    pendingIceRef.current.delete(remoteUid);
    setRemoteStreams((prev) => {
      if (!(remoteUid in prev)) return prev;
      const next = { ...prev };
      delete next[remoteUid];
      return next;
    });
  };

  const cleanupCallResources = async (notifyFirestore = true) => {
    inCallRef.current = false;
    const peerKeys = Array.from(peersRef.current.keys()) as string[];
    for (const uid of peerKeys) {
      closePeerConnection(uid);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setInCall(false);
    setRemoteStreams({});
    if (notifyFirestore) {
      await leaveGroupCallSlotAtomic(groupId, myUid);
    }
  };

  const getOrCreatePeer = (remoteUid: string): RTCPeerConnection => {
    const existing = peersRef.current.get(remoteUid);
    if (existing && existing.signalingState !== 'closed') {
      return existing;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    peersRef.current.set(remoteUid, pc);

    const localStream = localStreamRef.current;
    if (localStream) {
      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void sendWebRtcSignal({
          groupId,
          fromUid: myUid,
          toUid: remoteUid,
          type: 'ice',
          payload: JSON.stringify(event.candidate.toJSON())
        }).catch(() => {});
      }
    };

    pc.ontrack = (event) => {
      const incomingStream = event.streams?.[0] || new MediaStream([event.track]);
      setRemoteStreams((prev) => {
        const existing = prev[remoteUid];
        if (!event.streams?.[0] && existing) {
          if (!existing.getTracks().some((t) => t.id === event.track.id)) {
            existing.addTrack(event.track);
          }
          return { ...prev, [remoteUid]: existing };
        }
        return {
          ...prev,
          [remoteUid]: incomingStream
        };
      });
      setStreamVersion((v) => v + 1);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        closePeerConnection(remoteUid);
      }
    };

    return pc;
  };

  const flushPendingIce = async (remoteUid: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(remoteUid) || [];
    pendingIceRef.current.delete(remoteUid);
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale ICE
      }
    }
  };

  useEffect(() => {
    if (!inCall) return;

    const liveRemoteSet = new Set(getLiveCallUids(group));
    const activeRemoteUids = new Set<string>(
      participants
        .map((p) => p.uid)
        .filter((uid): uid is string => Boolean(uid) && uid !== myUid && liveRemoteSet.has(uid))
    );

    const existingPeerUids = Array.from(peersRef.current.keys()) as string[];
    for (const existingPeerUid of existingPeerUids) {
      if (!activeRemoteUids.has(existingPeerUid)) {
        closePeerConnection(existingPeerUid);
      }
    }

    for (const remoteUid of Array.from(activeRemoteUids)) {
      if (!peersRef.current.has(remoteUid) && myUid < remoteUid) {
        const pc = getOrCreatePeer(remoteUid);
        void (async () => {
          try {
            const offer = await pc.createOffer({
              offerToReceiveAudio: true,
              offerToReceiveVideo: true
            });
            await pc.setLocalDescription(offer);
            await sendWebRtcSignal({
              groupId,
              fromUid: myUid,
              toUid: remoteUid,
              type: 'offer',
              payload: JSON.stringify(offer)
            });
          } catch (err) {
            console.error('WebRTC offer creation failed:', err);
          }
        })();
      }
    }
  }, [inCall, participants, group.activeCallUids, group.activeCallHeartbeats, groupId, myUid]);

  useEffect(() => {
    if (!inCall) return;

    const unsub = subscribeIncomingWebRtcSignals(groupId, myUid, async (signals) => {
      for (const sig of signals) {
        try {
          if (!sig.fromUid || sig.fromUid === myUid) {
            await consumeWebRtcSignal(groupId, sig.id);
            continue;
          }
          const pc = getOrCreatePeer(sig.fromUid);
          const data = JSON.parse(sig.payload);

          if (sig.type === 'offer') {
            const isCollision = pc.signalingState !== 'stable';
            const isPolite = myUid > sig.fromUid;
            if (isCollision && !isPolite) {
              continue;
            }
            if (isCollision && isPolite) {
              await pc.setLocalDescription({ type: 'rollback' });
            }
            await pc.setRemoteDescription(new RTCSessionDescription(data));
            await flushPendingIce(sig.fromUid, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendWebRtcSignal({
              groupId,
              fromUid: myUid,
              toUid: sig.fromUid,
              type: 'answer',
              payload: JSON.stringify(answer)
            });
          } else if (sig.type === 'answer') {
            if (pc.signalingState === 'have-local-offer') {
              await pc.setRemoteDescription(new RTCSessionDescription(data));
              await flushPendingIce(sig.fromUid, pc);
            }
          } else if (sig.type === 'ice') {
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(data));
            } else {
              const queue = pendingIceRef.current.get(sig.fromUid) || [];
              queue.push(data);
              pendingIceRef.current.set(sig.fromUid, queue);
            }
          }
        } catch (err) {
          console.error('Signal handling error:', err);
        } finally {
          await consumeWebRtcSignal(groupId, sig.id);
        }
      }
    });

    return () => unsub();
  }, [inCall, groupId, myUid]);

  useEffect(() => {
    if (!inCall) return;
    const interval = setInterval(() => {
      void heartbeatGroupCallSlot(groupId, myUid);
    }, 22000);

    const handleUnload = () => {
      if (inCallRef.current) {
        void leaveGroupCallSlotAtomic(groupId, myUid);
      }
    };
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      clearInterval(interval);
      window.removeEventListener('beforeunload', handleUnload);
      if (inCallRef.current) {
        void cleanupCallResources(true);
      }
    };
  }, [inCall, groupId, myUid]);

  const handleJoinCall = async (withVideo: boolean) => {
    setCallError(null);
    setJoining(true);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Perangkat atau browser Anda belum mendukung panggilan WebRTC.');
      }

      let stream: MediaStream;
      let actualVideo = withVideo;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video: withVideo
            ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }
            : false
        });
      } catch (mediaErr: any) {
        if (withVideo) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            actualVideo = false;
          } catch (audioErr: any) {
            throw new Error(
              audioErr?.name === 'NotAllowedError' || mediaErr?.name === 'NotAllowedError'
                ? 'Izin mikrofon/kamera ditolak. Aktifkan izin di pengaturan browser atau Android.'
                : 'Gagal mengakses mikrofon atau kamera perangkat.'
            );
          }
        } else {
          throw new Error(
            mediaErr?.name === 'NotAllowedError'
              ? 'Izin mikrofon ditolak. Aktifkan izin di pengaturan browser atau Android.'
              : 'Gagal mengakses mikrofon perangkat.'
          );
        }
      }

      localStreamRef.current = stream;
      setAudioEnabled(true);
      setVideoEnabled(actualVideo);

      try {
        await joinGroupCallSlotAtomic({
          groupId,
          profile: myProfile,
          audioEnabled: true,
          videoEnabled: actualVideo,
          isVerifiedAdmin
        });
      } catch (slotErr) {
        stream.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
        throw slotErr;
      }

      setInCall(true);
    } catch (err: any) {
      setCallError(formatFriendlyError(err, 'Gagal bergabung ke room call.'));
    } finally {
      setJoining(false);
    }
  };

  const handleToggleAudio = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextAudio = !audioEnabled;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = nextAudio;
    });
    setAudioEnabled(nextAudio);
    void updateCallParticipantMediaState({
      groupId,
      uid: myUid,
      audioEnabled: nextAudio,
      videoEnabled
    });
  };

  const handleToggleVideo = async () => {
    const stream = localStreamRef.current;
    if (!stream) return;

    const existingVideoTracks = stream.getVideoTracks();
    if (existingVideoTracks.length > 0) {
      const nextVideo = !videoEnabled;
      existingVideoTracks.forEach((t) => {
        t.enabled = nextVideo;
      });
      setVideoEnabled(nextVideo);
      void updateCallParticipantMediaState({
        groupId,
        uid: myUid,
        audioEnabled,
        videoEnabled: nextVideo
      });
      return;
    }

    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }
      });
      const videoTrack = camStream.getVideoTracks()[0];
      if (!videoTrack) return;
      stream.addTrack(videoTrack);

      for (const [remoteUid, pc] of peersRef.current.entries()) {
        if (pc.signalingState === 'closed') continue;
        pc.addTrack(videoTrack, stream);
        // Renegotiate SDP so connected peers receive the newly added video track
        void (async () => {
          try {
            if (pc.signalingState !== 'stable') return;
            const offer = await pc.createOffer({
              offerToReceiveAudio: true,
              offerToReceiveVideo: true
            });
            await pc.setLocalDescription(offer);
            await sendWebRtcSignal({
              groupId,
              fromUid: myUid,
              toUid: remoteUid,
              type: 'offer',
              payload: JSON.stringify(offer)
            });
          } catch (renegErr) {
            console.error('WebRTC video renegotiation failed:', renegErr);
          }
        })();
      }

      setVideoEnabled(true);
      setStreamVersion((v) => v + 1);
      void updateCallParticipantMediaState({
        groupId,
        uid: myUid,
        audioEnabled,
        videoEnabled: true
      });
    } catch {
      setCallError('Kamera tidak tersedia atau izin kamera belum diberikan.');
    }
  };

  const liveUidSet = new Set(getLiveCallUids(group));
  const visibleParticipants = participants.filter(
    (p) => (p.uid === myUid && inCall) || liveUidSet.has(p.uid)
  );
  const liveCount = Math.max(visibleParticipants.length, countLiveCallParticipants(group));
  const activeCount = Math.min(MAX_GROUP_CALL_PARTICIPANTS, liveCount);
  const roomFull = countLiveCallParticipants(group) >= MAX_GROUP_CALL_PARTICIPANTS && !inCall;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4 shadow-xs text-gray-900">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3.5">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <Users className="size-4 text-gray-700" />
            <span>Panggilan Suara &amp; Video Grup</span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5 tabular-nums">
            Peserta aktif: {activeCount} / {MAX_GROUP_CALL_PARTICIPANTS} (maksimal 5 peserta dalam satu panggilan)
          </p>
        </div>

        {!inCall ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={joining || roomFull}
              onClick={() => void handleJoinCall(false)}
              className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              <PhoneCall className="size-4" />
              <span>{roomFull ? 'Penuh (5/5)' : joining ? 'Menyambung...' : 'Gabung Suara'}</span>
            </button>
            <button
              type="button"
              disabled={joining || roomFull}
              onClick={() => void handleJoinCall(true)}
              className="min-h-[44px] px-4 py-2 bg-gray-900 hover:bg-gray-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Video className="size-4" />
              <span>{roomFull ? 'Penuh (5/5)' : 'Gabung Video'}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleAudio}
              className={`min-h-[44px] px-3.5 py-2 border text-xs font-medium rounded-lg flex items-center gap-2 cursor-pointer ${
                audioEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-red-200 bg-red-50 text-red-600'
              }`}
            >
              {audioEnabled ? <Mic className="size-4" /> : <MicOff className="size-4" />}
              <span>{audioEnabled ? 'Mikrofon Aktif' : 'Mikrofon Mati'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleToggleVideo()}
              className={`min-h-[44px] px-3.5 py-2 border text-xs font-medium rounded-lg flex items-center gap-2 cursor-pointer ${
                videoEnabled
                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                  : 'border-gray-200 bg-gray-50 text-gray-700'
              }`}
            >
              {videoEnabled ? <Video className="size-4" /> : <VideoOff className="size-4" />}
              <span>{videoEnabled ? 'Kamera Aktif' : 'Kamera Mati'}</span>
            </button>
            <button
              type="button"
              onClick={() => void cleanupCallResources(true)}
              className="min-h-[44px] px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer"
            >
              <PhoneOff className="size-4" />
              <span>Keluar Panggilan</span>
            </button>
          </div>
        )}
      </div>

      {callError && (
        <div className="p-3 border border-red-200 bg-red-50 rounded-lg text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0 text-red-500" />
          <span>{callError}</span>
        </div>
      )}

      {visibleParticipants.length === 0 ? (
        <div className="py-8 text-center text-xs text-gray-500 bg-gray-50 rounded-lg border border-dashed border-gray-200">
          Belum ada peserta di saluran suara ini. Tekan <strong>Gabung Suara</strong> atau <strong>Gabung Video</strong> untuk memulai panggilan grup (maks. 5 orang).
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleParticipants.map((p) => {
            const isSelf = p.uid === myUid;
            const stream = isSelf ? localStreamRef.current : remoteStreams[p.uid] || null;
            return (
              <div key={p.uid}>
                <RemoteMediaTile
                  participant={p}
                  stream={stream}
                  streamVersion={streamVersion}
                  isSelf={isSelf}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
