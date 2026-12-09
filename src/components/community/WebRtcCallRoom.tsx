import React, { useEffect, useRef, useState } from 'react';
import {
  PhoneCall,
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  VolumeX,
  AlertTriangle
} from 'lucide-react';
import {
  CallParticipantRecord,
  ChatGroupRecord,
  MutedUserRecord,
  PublicProfile,
  consumeWebRtcSignal,
  countLiveCallParticipants,
  formatFriendlyError,
  formatRemainingMute,
  getLiveCallUids,
  heartbeatGroupCallSlot,
  isMuteActive,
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
  activeMute?: MutedUserRecord | null;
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
    <div
      className={`relative bg-[#111214] border rounded-2xl overflow-hidden min-h-[200px] sm:min-h-[220px] flex flex-col items-center justify-center p-4 transition-colors ${
        participant.audioEnabled ? 'border-[#23a55a]/45' : 'border-white/[0.08]'
      }`}
    >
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
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20 pointer-events-none" />
      )}

      {!hasLiveVideo && (
        <div className="relative z-10 flex flex-col items-center gap-2 py-3">
          <LuxuryAvatarFrame
            avatarUrl={participant.avatarUrl}
            username={participant.username}
            frameId={participant.equippedFrame}
            size="lg"
            isDaoSovereign={participant.isDaoSovereign}
          />
        </div>
      )}

      <div className="relative z-10 mt-auto w-full flex items-center justify-between gap-2 pt-2">
        <div className="min-w-0 bg-black/55 backdrop-blur-xs px-2.5 py-1 rounded-lg">
          <div className="text-xs font-semibold text-white truncate flex items-center gap-1">
            <span>{participant.username}</span>
            {isSelf && <span className="text-[10px] text-[#b5bac1]">(Anda)</span>}
          </div>
          <div className="text-[10px] text-[#b5bac1] tabular-nums">
            {participant.isDaoSovereign ? 'Lv. 99999 · DAO SURGAWI' : `Lv. ${participant.level}`}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`p-1.5 rounded-full ${
              participant.audioEnabled
                ? 'bg-[#23a55a]/25 text-[#6ee7a0]'
                : 'bg-[#da373c]/30 text-[#ff8b8e]'
            }`}
            title={participant.audioEnabled ? 'Mikrofon Aktif' : 'Mikrofon Dibisukan'}
          >
            {participant.audioEnabled ? <Mic className="size-3.5" /> : <MicOff className="size-3.5" />}
          </span>
          <span
            className={`p-1.5 rounded-full ${
              participant.videoEnabled
                ? 'bg-[#5865f2]/30 text-[#a5b4fc]'
                : 'bg-[#2b2d31] text-[#80848e]'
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
  isVerifiedAdmin = false,
  activeMute = null
}: WebRtcCallRoomProps) {
  const [participants, setParticipants] = useState<CallParticipantRecord[]>([]);
  const [inCall, setInCall] = useState(false);
  const [joining, setJoining] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [streamVersion, setStreamVersion] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const inCallRef = useRef(false);
  inCallRef.current = inCall;
  const audioEnabledRef = useRef(true);
  audioEnabledRef.current = audioEnabled;
  const videoEnabledRef = useRef(false);
  videoEnabledRef.current = videoEnabled;

  const groupId = group.id;
  const myUid = myProfile.uid;
  const isMutedNow = !isVerifiedAdmin && isMuteActive(activeMute, nowMs);

  useEffect(() => {
    if (!activeMute && participants.length === 0) return;
    const stepMs = activeMute && !isVerifiedAdmin && activeMute.mutedUntilMs > Date.now() ? 1000 : 15000;
    const t = setInterval(() => setNowMs(Date.now()), stepMs);
    return () => clearInterval(t);
  }, [activeMute, isVerifiedAdmin, participants.length]);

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

  // If user gets muted while actively in a voice call, leave gracefully
  useEffect(() => {
    if (isMutedNow && inCallRef.current) {
      void cleanupCallResources(true);
      setCallError('Anda sedang di-mute sehingga dikeluarkan dari panggilan suara.');
    }
  }, [isMutedNow]);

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
        const existingStream = prev[remoteUid];
        if (!event.streams?.[0] && existingStream) {
          if (!existingStream.getTracks().some((t) => t.id === event.track.id)) {
            existingStream.addTrack(event.track);
          }
          return { ...prev, [remoteUid]: existingStream };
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
    if (isMutedNow && activeMute) {
      setCallError(
        `Anda sedang di-mute (${formatRemainingMute(activeMute.mutedUntilMs, nowMs)}) dan tidak dapat bergabung ke panggilan.`
      );
      return;
    }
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
    const nextAudio = !audioEnabledRef.current;
    audioEnabledRef.current = nextAudio;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = nextAudio;
    });
    setAudioEnabled(nextAudio);
    void updateCallParticipantMediaState({
      groupId,
      uid: myUid,
      audioEnabled: nextAudio,
      videoEnabled: videoEnabledRef.current
    });
  };

  const handleToggleVideo = async () => {
    const stream = localStreamRef.current;
    if (!stream) return;

    const existingVideoTracks = stream.getVideoTracks();
    if (existingVideoTracks.length > 0) {
      const nextVideo = !videoEnabledRef.current;
      videoEnabledRef.current = nextVideo;
      existingVideoTracks.forEach((t) => {
        t.enabled = nextVideo;
      });
      setVideoEnabled(nextVideo);
      void updateCallParticipantMediaState({
        groupId,
        uid: myUid,
        audioEnabled: audioEnabledRef.current,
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

      const renegotiatePeer = async (remoteUid: string, pc: RTCPeerConnection, attempt = 0) => {
        if (pc.signalingState === 'closed') return;
        if (pc.signalingState !== 'stable') {
          if (attempt < 4) {
            window.setTimeout(() => {
              void renegotiatePeer(remoteUid, pc, attempt + 1);
            }, 450);
          }
          return;
        }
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
        } catch (renegErr) {
          console.error('WebRTC video renegotiation failed:', renegErr);
        }
      };

      for (const [remoteUid, pc] of peersRef.current.entries()) {
        if (pc.signalingState === 'closed') continue;
        pc.addTrack(videoTrack, stream);
        void renegotiatePeer(remoteUid, pc, 0);
      }

      videoEnabledRef.current = true;
      setVideoEnabled(true);
      setStreamVersion((v) => v + 1);
      void updateCallParticipantMediaState({
        groupId,
        uid: myUid,
        audioEnabled: audioEnabledRef.current,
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
    <div className="bg-[#0e0f11] border border-white/[0.07] rounded-2xl p-4 sm:p-5 space-y-5 text-[#f2f3f5] min-h-[420px] flex flex-col justify-between">
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3.5">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#f2f3f5]">
              <Volume2 className="size-4 text-[#23a55a]" />
              <span>Saluran Suara &amp; Video · {group.name}</span>
            </div>
            <p className="text-xs text-[#949ba4] mt-0.5 tabular-nums">
              {activeCount} / {MAX_GROUP_CALL_PARTICIPANTS} peserta aktif · WebRTC P2P terenkripsi
            </p>
          </div>
          {inCall && (
            <span className="text-xs font-semibold text-[#6ee7a0]">Terhubung ke saluran</span>
          )}
        </div>

        {isMutedNow && activeMute && (
          <div className="p-3.5 border border-[#f0b232]/35 bg-[#f0b232]/10 rounded-xl text-xs text-[#f0b232] flex items-center gap-2.5">
            <VolumeX className="size-4 shrink-0" />
            <div>
              <strong>Anda sedang di-mute</strong> · Sisa{' '}
              <span className="tabular-nums font-bold">
                {formatRemainingMute(activeMute.mutedUntilMs, nowMs)}
              </span>{' '}
              ({activeMute.reason}). Panggilan suara &amp; video dinonaktifkan sementara.
            </div>
          </div>
        )}

        {callError && (
          <div className="p-3 border border-[#da373c]/40 bg-[#da373c]/10 rounded-xl text-xs text-[#ff8b8e] flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" />
            <span>{callError}</span>
          </div>
        )}

        {visibleParticipants.length === 0 ? (
          <div className="py-14 text-center space-y-2 bg-[#16171a] rounded-2xl border border-white/[0.05] px-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#23a55a]/15 text-[#23a55a] flex items-center justify-center">
              <Volume2 className="size-6" />
            </div>
            <p className="text-sm font-semibold text-[#f2f3f5]">Belum ada peserta di saluran suara</p>
            <p className="text-xs text-[#949ba4] max-w-xs mx-auto">
              Tekan tombol di bawah untuk bergabung ke panggilan suara atau video grup (maks. 5 orang).
            </p>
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

      {/* OwnCord Floating Bottom Control Dock */}
      <div className="pt-2 flex items-center justify-center">
        {!inCall ? (
          <div className="inline-flex items-center gap-2.5 bg-[#1e1f22] border border-white/[0.08] p-2 rounded-2xl shadow-xl">
            <button
              type="button"
              disabled={joining || roomFull || isMutedNow}
              onClick={() => void handleJoinCall(false)}
              className="min-h-[44px] px-5 py-2.5 bg-[#23a55a] hover:bg-[#1f904e] disabled:opacity-40 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer transition-colors"
            >
              <PhoneCall className="size-4" />
              <span>{roomFull ? 'Penuh (5/5)' : joining ? 'Menyambung...' : 'Gabung Suara'}</span>
            </button>
            <button
              type="button"
              disabled={joining || roomFull || isMutedNow}
              onClick={() => void handleJoinCall(true)}
              className="min-h-[44px] px-5 py-2.5 bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-40 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Video className="size-4" />
              <span>{roomFull ? 'Penuh (5/5)' : 'Gabung Video'}</span>
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-3 bg-[#1e1f22] border border-white/[0.08] px-4 py-2.5 rounded-full shadow-2xl">
            <button
              type="button"
              onClick={handleToggleAudio}
              aria-label={audioEnabled ? 'Bisukan Mikrofon' : 'Aktifkan Mikrofon'}
              title={audioEnabled ? 'Bisukan Mikrofon' : 'Aktifkan Mikrofon'}
              className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                audioEnabled
                  ? 'bg-[#2b2d31] hover:bg-[#35373c] text-white'
                  : 'bg-white text-[#111214]'
              }`}
            >
              {audioEnabled ? <Mic className="size-5" /> : <MicOff className="size-5" />}
            </button>
            <button
              type="button"
              onClick={() => void handleToggleVideo()}
              aria-label={videoEnabled ? 'Matikan Kamera' : 'Nyalakan Kamera'}
              title={videoEnabled ? 'Matikan Kamera' : 'Nyalakan Kamera'}
              className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                videoEnabled
                  ? 'bg-[#5865f2] hover:bg-[#4752c4] text-white'
                  : 'bg-[#2b2d31] hover:bg-[#35373c] text-white'
              }`}
            >
              {videoEnabled ? <Video className="size-5" /> : <VideoOff className="size-5" />}
            </button>
            <button
              type="button"
              onClick={() => void cleanupCallResources(true)}
              aria-label="Keluar Panggilan"
              title="Keluar Panggilan"
              className="w-12 h-12 rounded-full bg-[#da373c] hover:bg-[#be2d32] text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <PhoneOff className="size-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
