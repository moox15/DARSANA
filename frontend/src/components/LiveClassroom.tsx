import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Copy, Link2, Maximize2, Mic, MicOff, Minimize2, MonitorUp, PhoneOff, Send, ShieldCheck, Users, VideoOff, Wifi } from 'lucide-react';
import { apiRequest } from '../sharedApi';
import Whiteboard from './Whiteboard';
import type { Plan } from '../subscriptionApi';

type Room = { id: number; title: string; student_name: string; status: 'waiting' | 'active' | 'ended'; expires_at: string; invite_token?: string; invite_url?: string };
type Signal = { id: number; sender: 'teacher' | 'student'; kind: 'offer' | 'answer' | 'ice' | 'chat' | 'board'; payload: Record<string, unknown> };
type ChatMessage = { id: string; sender: string; text: string; mine: boolean };

function getMicrophoneConstraints(): MediaStreamConstraints {
  return {
    audio: {
      echoCancellation: { ideal: true },
      noiseSuppression: { ideal: true },
      autoGainControl: { ideal: true },
      channelCount: { ideal: 1 },
    },
    video: false,
  };
}

function getScreenShareSupport(): { supported: boolean; reason: string } {
  if (typeof window === 'undefined' || !window.isSecureContext) {
    return { supported: false, reason: 'مشاركة الشاشة تحتاج فتح DARSANA من رابط HTTPS آمن.' };
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    return { supported: false, reason: 'هذا المتصفح أو نظام التشغيل لا يوفّر مشاركة الشاشة الكاملة للمواقع. لا يستطيع الموقع تجاوز هذا القيد؛ جرّب متصفحًا أو جهازًا يتيح Screen Capture.' };
  }
  return { supported: true, reason: '' };
}

function describeScreenShareError(error: unknown, english: boolean): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return english ? 'Screen sharing was cancelled or permission was denied.' : 'تم إلغاء مشاركة الشاشة أو رفض إذن المشاركة.';
  if (name === 'NotFoundError') return english ? 'No screen or window is available to share.' : 'لم يعثر المتصفح على شاشة أو نافذة يمكن مشاركتها.';
  if (name === 'NotReadableError') return english ? 'The selected screen could not be captured. Close other screen-capture apps and try again.' : 'تعذّر التقاط الشاشة المحددة. أغلق أي تطبيق آخر يستخدم تسجيل الشاشة ثم حاول مجددًا.';
  if (name === 'InvalidStateError') return english ? 'Return to the classroom tab and start screen sharing again.' : 'ارجع إلى تبويب الحصة وابدأ مشاركة الشاشة مرة أخرى.';
  return error instanceof Error ? error.message : (english ? 'Could not start screen sharing.' : 'تعذّر بدء مشاركة الشاشة.');
}
type Props = { mode: 'teacher' | 'student'; token?: string; inviteToken?: string; english?: boolean; onBack?: () => void; boardTitle?: string; plan?: Plan };

export default function LiveClassroom({ mode, token = '', inviteToken = '', english = false, onBack, boardTitle = 'درس مباشر', plan = 'free' }: Props) {
  const t = (ar: string, en: string) => english ? en : ar;
  const [room, setRoom] = useState<Room | null>(null);
  const [studentName, setStudentName] = useState('');
  const [joined, setJoined] = useState(false);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [muted, setMuted] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [screenShareSupport, setScreenShareSupport] = useState<{ supported: boolean; reason: string } | null>(null);
  const [chatText, setChatText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [remoteReady, setRemoteReady] = useState(false);
  const [remoteVideoReady, setRemoteVideoReady] = useState(false);
  const [sharedBoardImage, setSharedBoardImage] = useState('');
  const studentBoardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const boardDataChannelRef = useRef<RTCDataChannel | null>(null);
  const realtimeStrokeRef = useRef<{ color: string; width: number; tool: string } | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const focusContainerRef = useRef<HTMLElement | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const videoSenderRef = useRef<RTCRtpSender | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoCardRef = useRef<HTMLDivElement | null>(null);
  const [remoteVideoFullscreen, setRemoteVideoFullscreen] = useState(false);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const cursorRef = useRef(0);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const connectInFlightRef = useRef(false);
  const autoConnectRoomRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const invitePath = '/api/live-classroom/invite/' + encodeURIComponent(inviteToken);

  useEffect(() => {
    setScreenShareSupport(getScreenShareSupport());
    const syncFullscreen = () => {
      if (!document.fullscreenElement) setFocusMode(false);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  useEffect(() => {
    const syncRemoteFullscreen = () => setRemoteVideoFullscreen(document.fullscreenElement === remoteVideoCardRef.current);
    document.addEventListener('fullscreenchange', syncRemoteFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncRemoteFullscreen);
  }, []);

  const toggleRemoteVideoFullscreen = async () => {
    const target = remoteVideoCardRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement === target) {
        await document.exitFullscreen();
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else {
        setNotice(t('ملء الشاشة غير مدعوم في هذا المتصفح.', 'Fullscreen is not supported in this browser.'));
      }
    } catch {
      setNotice(t('تعذر تكبير مشاركة الشاشة. جرّب من متصفح يدعم ملء الشاشة.', 'Could not maximize the screen share. Try a browser with fullscreen support.'));
    }
  };

  const toggleFocusMode = async () => {
    if (focusMode) {
      if (document.fullscreenElement && document.exitFullscreen) {
        try { await document.exitFullscreen(); } catch { /* CSS focus mode remains available */ }
      }
      setFocusMode(false);
      return;
    }
    setFocusMode(true);
    const element = focusContainerRef.current;
    if (element?.requestFullscreen) {
      try { await element.requestFullscreen(); } catch { /* use the fixed full-screen layout fallback */ }
    }
  };
  const teacherPath = '/api/live-classroom/sessions/' + room?.id;
  const request = useCallback(async <T,>(path: string, init?: RequestInit) => {
    const requestHeaders = new Headers(init?.headers);
    if (token) requestHeaders.set('Authorization', 'Bearer ' + token);
    return apiRequest<T>(path, { ...init, headers: Object.fromEntries(requestHeaders.entries()) });
  }, [token]);

  const createSession = async () => {
    setBusy(true); setError(''); setNotice(''); setMessages([]); cursorRef.current = 0; pendingIceRef.current = []; pendingOfferRef.current = null;
    try {
      const next = await request<Room>('/api/live-classroom/sessions', { method: 'POST', body: JSON.stringify({ title: t('حصة مباشرة', 'Live classroom') }) });
      setRoom(next);
      setNotice(t('رابط الدعوة جاهز. ابعته للطالب عشان يطلب الدخول.', 'Invite link is ready. Send it to your student.'));
    } catch (e) { setError(e instanceof Error ? e.message : t('تعذر إنشاء الحصة', 'Could not create the classroom')); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (mode !== 'student' || !inviteToken) return;
    let cancelled = false;
    request<Room>(invitePath).then(value => { if (!cancelled) setRoom(value); }).catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : t('رابط الحصة غير صالح', 'This classroom link is invalid')); });
    return () => { cancelled = true; };
  }, [mode, inviteToken, invitePath, request]);

  const sendSignal = useCallback(async (kind: Signal['kind'], payload: Record<string, unknown>) => {
    const path = mode === 'teacher' ? teacherPath + '/signals' : invitePath + '/signals';
    if (!path || path.includes('undefined')) return;
    await request(path, { method: 'POST', body: JSON.stringify({ kind, payload }) });
  }, [mode, teacherPath, invitePath, request]);

  const applyRealtimeBoardEvent = (raw: string) => {
    let event: { type?: string; x?: number; y?: number; color?: string; width?: number; tool?: string };
    try { event = JSON.parse(raw); } catch { return; }
    const canvas = studentBoardCanvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    if (event.type === 'start' && typeof event.x === 'number' && typeof event.y === 'number') {
      const stroke = { color: event.color || '#183f37', width: Math.max(1, (event.width || 0.004) * rect.width), tool: event.tool || 'pen' };
      realtimeStrokeRef.current = stroke;
      context.beginPath();
      context.moveTo(event.x * rect.width, event.y * rect.height);
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.width;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    } else if (event.type === 'move' && realtimeStrokeRef.current && typeof event.x === 'number' && typeof event.y === 'number') {
      context.lineTo(event.x * rect.width, event.y * rect.height);
      context.stroke();
      context.beginPath();
      context.moveTo(event.x * rect.width, event.y * rect.height);
    } else if (event.type === 'end') {
      realtimeStrokeRef.current = null;
      context.globalCompositeOperation = 'source-over';
      context.beginPath();
    }
  };

  const sendRealtimeBoardEvent = (event: { type: 'start' | 'move' | 'end'; x?: number; y?: number; color?: string; width?: number; tool?: 'pen' | 'highlighter' | 'eraser'; stageWidth?: number; stageHeight?: number }) => {
    const channel = boardDataChannelRef.current;
    if (mode !== 'teacher' || channel?.readyState !== 'open' || channel.bufferedAmount > 96_000) return;
    try { channel.send(JSON.stringify(event)); } catch { /* channel may close between the ready-state check and send */ }
  };

  useEffect(() => {
    if (mode !== 'student' || !studentBoardCanvasRef.current) return;
    const canvas = studentBoardCanvasRef.current;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      realtimeStrokeRef.current = null;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => observer.disconnect();
  }, [mode, sharedBoardImage, focusMode, remoteVideoReady]);

  const prepareMicrophone = async () => {
    const existing = localStreamRef.current;
    if (existing?.getAudioTracks().some(track => track.readyState === 'live')) return existing;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(t('المتصفح لا يدعم تشغيل الميكروفون.', 'This browser does not support microphone access.'));
    const media = await navigator.mediaDevices.getUserMedia(getMicrophoneConstraints());
    media.getAudioTracks().forEach(track => { track.enabled = false; track.contentHint = 'speech'; });
    localStreamRef.current = media;
    return media;
  };

  const flushIce = async (pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.splice(0);
    for (const candidate of queued) {
      try { await pc.addIceCandidate(candidate); } catch { /* stale ICE candidate */ }
    }
  };

  const ensurePeer = async () => {
    if (peerRef.current && localStreamRef.current) return peerRef.current;
    if (peerRef.current) peerRef.current.close();
    peerRef.current = null;
    videoSenderRef.current = null;
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
      ],
      iceCandidatePoolSize: 4,
    });
    peerRef.current = pc;
    const remote = new MediaStream();
    remoteStreamRef.current = remote;
    pc.ondatachannel = event => {
      if (event.channel.label !== 'darsana-board') return;
      boardDataChannelRef.current = event.channel;
      event.channel.onmessage = message => { if (mode === 'student' && typeof message.data === 'string') applyRealtimeBoardEvent(message.data); };
      event.channel.onclose = () => { if (boardDataChannelRef.current === event.channel) boardDataChannelRef.current = null; };
    };
    if (mode === 'teacher') {
      const channel = pc.createDataChannel('darsana-board');
      boardDataChannelRef.current = channel;
      channel.onclose = () => { if (boardDataChannelRef.current === channel) boardDataChannelRef.current = null; };
    }
    pc.ontrack = event => {
      const incoming = event.streams[0]?.getTracks() || [event.track];
      incoming.forEach(track => { if (!remote.getTracks().some(item => item.id === track.id)) remote.addTrack(track); });
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remote;
      const updateRemoteMediaState = () => {
        setRemoteReady(remote.getTracks().some(track => track.readyState === 'live' && !track.muted));
        setRemoteVideoReady(remote.getVideoTracks().some(track => track.readyState === 'live' && !track.muted));
      };
      event.track.onunmute = updateRemoteMediaState;
      event.track.onmute = updateRemoteMediaState;
      updateRemoteMediaState();
    };
    pc.onicecandidate = event => {
      if (event.candidate) void sendSignal('ice', event.candidate.toJSON() as unknown as Record<string, unknown>).catch(e => setError(e instanceof Error ? e.message : 'ICE error'));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
        setError('');
        setNotice(t('الاتصال جاهز', 'Connection established'));
        return;
      }
      if (pc.connectionState !== 'failed' && pc.connectionState !== 'disconnected') return;
      setNotice(t('الاتصال انقطع مؤقتًا، بنحاول نرجعه.', 'Connection interrupted; attempting to reconnect.'));
      // The teacher is the single offerer during recovery to avoid offer collisions.
      if (mode !== 'teacher' || reconnectTimerRef.current !== null) return;
      reconnectTimerRef.current = window.setTimeout(async () => {
        reconnectTimerRef.current = null;
        if (peerRef.current !== pc || pc.signalingState === 'closed') return;
        try {
          const offer = await pc.createOffer({ iceRestart: true });
          await pc.setLocalDescription(offer);
          await sendSignal('offer', { type: offer.type, sdp: offer.sdp || '' });
        } catch (e) {
          setError(e instanceof Error ? e.message : t('تعذرت إعادة الاتصال. حاول بدء الاتصال مرة أخرى.', 'Could not restart the connection. Please reconnect.'));
        }
      }, pc.connectionState === 'failed' ? 700 : 2500);
    };
    let media: MediaStream;
    try {
      media = localStreamRef.current || await navigator.mediaDevices.getUserMedia(getMicrophoneConstraints());
      localStreamRef.current = media;
      media.getAudioTracks().forEach(track => { track.enabled = true; track.contentHint = 'speech'; pc.addTrack(track, media); });
      setMuted(false);
    } catch (error) {
      pc.close();
      peerRef.current = null;
      throw error;
    }
    videoSenderRef.current = pc.addTransceiver('video', { direction: 'sendrecv' }).sender;
    setConnected(true);
    return pc;
  };

  const connect = async () => {
    if (connected || connectInFlightRef.current || !room || room.status !== 'active') return;
    connectInFlightRef.current = true;
    setBusy(true); setError('');
    try {
      const pc = await ensurePeer();
      if (mode === 'teacher') {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendSignal('offer', { type: offer.type, sdp: offer.sdp || '' });
      } else if (pendingOfferRef.current) {
        await pc.setRemoteDescription(pendingOfferRef.current);
        pendingOfferRef.current = null;
        await flushIce(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignal('answer', { type: answer.type, sdp: answer.sdp || '' });
      }
      setNotice(t('الميكروفون جاهز. في انتظار الطرف الآخر...', 'Microphone ready. Waiting for the other participant...'));
    } catch (e) {
      peerRef.current?.close(); peerRef.current = null; videoSenderRef.current = null;
      localStreamRef.current?.getTracks().forEach(track => track.stop()); localStreamRef.current = null;
      setError(e instanceof Error ? e.message : t('تعذر تشغيل الميكروفون', 'Could not start microphone'));
      setConnected(false);
    } finally { connectInFlightRef.current = false; setBusy(false); }
  };

  useEffect(() => {
    if (!room || room.status !== 'active' || connected || busy || connectInFlightRef.current || autoConnectRoomRef.current === room.id) return;
    autoConnectRoomRef.current = room.id;
    void connect();
  }, [room?.id, room?.status, connected, busy, mode]);

  const processSignal = async (signal: Signal) => {
    if (signal.kind === 'board' && mode === 'student') {
      const image = String(signal.payload.image || '');
      if (image.startsWith('data:image/jpeg;base64,') && image.length <= 240_000) {
        setSharedBoardImage(image);
        const canvas = studentBoardCanvasRef.current;
        const context = canvas?.getContext('2d');
        if (canvas && context) { context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, canvas.width, canvas.height); }
        realtimeStrokeRef.current = null;
      }
      return;
    }
    if (signal.kind === 'chat') {
      const text = String(signal.payload.text || '');
      setMessages(current => [...current, { id: String(signal.id), sender: signal.sender === 'teacher' ? t('المدرس', 'Teacher') : (room?.student_name || t('الطالب', 'Student')), text, mine: false }]);
      return;
    }
    if (signal.kind === 'ice') {
      const candidate = signal.payload as unknown as RTCIceCandidateInit;
      if (!peerRef.current?.remoteDescription) pendingIceRef.current.push(candidate);
      else { try { await peerRef.current.addIceCandidate(candidate); } catch { /* ignore stale candidate */ } }
      return;
    }
    if (signal.kind === 'offer' && mode === 'student' && !peerRef.current) {
      pendingOfferRef.current = signal.payload as unknown as RTCSessionDescriptionInit;
      return;
    }
    const pc = peerRef.current;
    if (!pc) return;
    if (signal.kind === 'offer' && mode === 'student') {
      await pc.setRemoteDescription(signal.payload as unknown as RTCSessionDescriptionInit);
      await flushIce(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal('answer', { type: answer.type, sdp: answer.sdp || '' });
    } else if (signal.kind === 'answer' && mode === 'teacher') {
      await pc.setRemoteDescription(signal.payload as unknown as RTCSessionDescriptionInit);
      await flushIce(pc);
    }
  };

  useEffect(() => {
    if (!room || room.status === 'ended') return;
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const path = mode === 'teacher' ? teacherPath + '/sync?after_id=' + cursorRef.current : invitePath + '/sync?after_id=' + cursorRef.current;
        const result = await request<{ room: Room; items: Signal[] }>(path);
        if (cancelled) return;
        setRoom(current => current ? { ...current, ...result.room } : result.room);
        for (const signal of result.items) {
          if (cancelled) return;
          cursorRef.current = Math.max(cursorRef.current, signal.id);
          try { await processSignal(signal); } catch (e) { setError(e instanceof Error ? e.message : 'Signaling error'); }
        }
      } catch (e) {
        if (!cancelled && e instanceof Error && /انتهت|expired|410/i.test(e.message)) setRoom(current => current ? { ...current, status: 'ended' } : current);
        else if (!cancelled) setError(e instanceof Error ? e.message : t('تعذر تحديث الحصة', 'Could not refresh classroom'));
      } finally {
        if (!cancelled) timer = window.setTimeout(poll, room.status === 'active' ? 900 : 1800);
      }
    };
    void poll();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [room?.id, room?.status, mode, teacherPath, invitePath, request]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      if (remoteReady) void remoteVideoRef.current.play().catch(() => {
        setNotice(t('لو الصوت لم يعمل، اضغط بدء الاتصال مرة أخرى للسماح بتشغيل الصوت.', 'If audio does not play, tap Connect audio again to allow playback.'));
      });
    }
  }, [remoteReady, connected]);

  useEffect(() => {
    if (localVideoRef.current && screenStreamRef.current) localVideoRef.current.srcObject = screenStreamRef.current;
  }, [sharing]);

  const join = async () => {
    setBusy(true); setError('');
    try {
      try { await prepareMicrophone(); }
      catch (micError) { setNotice(t('طلب الدخول هيكمل، لكن لازم تسمح بالميكروفون عشان الصوت يشتغل تلقائيًا.', 'Your join request will continue, but microphone permission is needed for automatic audio.')); }
      const result = await request<Room>(invitePath + '/join', { method: 'POST', body: JSON.stringify({ student_name: studentName.trim() }) });
      setRoom(result); setJoined(true);
      setNotice(t('طلبك اتبعت للمدرس. استنى الموافقة.', 'Your request was sent. Waiting for teacher approval.'));
    } catch (e) { setError(e instanceof Error ? e.message : t('تعذر طلب الدخول', 'Could not request access')); }
    finally { setBusy(false); }
  };

  const roomAction = async (action: 'approve' | 'decline' | 'end') => {
    if (!room) return;
    setBusy(true); setError('');
    try {
      if (action === 'approve') {
        try { await prepareMicrophone(); }
        catch { setNotice(t('تمت الموافقة، اسمح للمتصفح باستخدام الميكروفون عند ظهور الطلب.', 'Approved. Allow microphone access if your browser asks.')); }
      }
      const updated = await request<Room>(teacherPath + '/action/' + action, { method: 'POST' });
      setRoom(updated);
      if (action === 'approve') setNotice(t('تمت الموافقة. جاري تشغيل الاتصال والميكروفون تلقائيًا...', 'Approved. Connecting audio automatically...'));
      if (action === 'decline' || action === 'end') cleanup();
    } catch (e) { setError(e instanceof Error ? e.message : t('تعذر تنفيذ الإجراء', 'Action failed')); }
    finally { setBusy(false); }
  };

  const cleanup = () => {
    if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current); reconnectTimerRef.current = null;
    boardDataChannelRef.current?.close(); boardDataChannelRef.current = null; realtimeStrokeRef.current = null;
    peerRef.current?.close(); peerRef.current = null; videoSenderRef.current = null;
    localStreamRef.current?.getTracks().forEach(track => track.stop()); localStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach(track => track.stop()); screenStreamRef.current = null;
    remoteStreamRef.current = null;
    pendingIceRef.current = []; pendingOfferRef.current = null;
    setConnected(false); setSharing(false); setRemoteReady(false); setRemoteVideoReady(false);
  };

  const toggleMic = () => {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach(track => { track.enabled = !next; });
    setMuted(next);
  };

  const publishBoardSnapshot = useCallback(async (image: string) => {
    if (mode !== 'teacher' || !room || room.status !== 'active' || image.length > 240_000) return;
    try { await sendSignal('board', { image }); }
    catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحديث السبورة عند الطالب', 'Could not update the student board')); }
  }, [mode, room?.id, room?.status, sendSignal]);

  const startShare = async () => {
    const support = getScreenShareSupport();
    setScreenShareSupport(support);
    if (!support.supported) {
      setError(t(support.reason, 'This browser or operating system does not expose full-screen capture to websites. The site cannot bypass this restriction; try a browser or device that supports Screen Capture.'));
      return;
    }
    if (!peerRef.current || !videoSenderRef.current) {
      setError(t('ابدأ الاتصال قبل مشاركة الشاشة.', 'Connect before sharing your screen.'));
      return;
    }
    try {
      // Must be called directly from the user's click; browsers require a fresh user gesture.
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 15, max: 24 } },
          audio: false,
        });
      } catch (captureError) {
        // Some mobile/desktop browsers expose screen capture but reject advanced constraints.
        if (captureError instanceof DOMException && captureError.name === 'OverconstrainedError') {
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        } else {
          throw captureError;
        }
      }
      const videoTracks = stream.getVideoTracks();
      if (!videoTracks.length) throw new Error(t('لم يتم اختيار مصدر فيديو للمشاركة.', 'No video source was selected for sharing.'));
      screenStreamRef.current = stream;
      for (const track of videoTracks) {
        track.contentHint = 'detail';
        await videoSenderRef.current.replaceTrack(track);
      }
      try {
        const senderParameters = videoSenderRef.current.getParameters();
        if (senderParameters.encodings?.length) {
          senderParameters.encodings[0].maxBitrate = 2_500_000;
          senderParameters.encodings[0].maxFramerate = 20;
          senderParameters.degradationPreference = 'maintain-resolution';
          await videoSenderRef.current.setParameters(senderParameters);
        }
      } catch {
        // Keep browser defaults when an implementation does not support sender tuning.
      }
      videoTracks.forEach(track => { track.onended = () => stopShare(); });
      setSharing(true);
      setError('');
      setNotice(t('بدأت مشاركة الشاشة. اختر إيقاف المشاركة لإنهائها.', 'Screen sharing started. Select Stop sharing to end it.'));
    } catch (e) {
      screenStreamRef.current?.getTracks().forEach(track => track.stop());
      screenStreamRef.current = null;
      setSharing(false);
      if (!(e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'AbortError'))) {
        setError(describeScreenShareError(e, english));
      }
    }
  };

  const stopShare = () => {
    screenStreamRef.current?.getTracks().forEach(track => { track.stop(); });
    void videoSenderRef.current?.replaceTrack(null);
    screenStreamRef.current = null;
    setSharing(false);
  };

  const sendChat = async (event: FormEvent) => {
    event.preventDefault();
    const text = chatText.trim();
    if (!text || !connected) return;
    try {
      await sendSignal('chat', { text });
      setMessages(current => [...current, { id: 'local-' + Date.now(), sender: t('أنت', 'You'), text, mine: true }]);
      setChatText('');
    } catch (e) { setError(e instanceof Error ? e.message : t('تعذر إرسال الرسالة', 'Could not send message')); }
  };

  useEffect(() => () => cleanup(), []);

  const copyInvite = async () => {
    if (!room?.invite_url) return;
    try { await navigator.clipboard.writeText(room.invite_url); setNotice(t('تم نسخ رابط الدعوة', 'Invite link copied')); }
    catch { setNotice(room.invite_url); }
  };

  if (mode === 'student' && room?.status === 'waiting' && !joined) {
    return <section className="live-page" dir={english ? 'ltr' : 'rtl'}><section className="live-panel live-join"><div className="live-brand">DARSANA <span>LIVE</span></div><div className="live-icon"><Users/></div><h1>{t('انضم للحصة المباشرة', 'Join live classroom')}</h1><p>{room.title}</p><label>{t('اسمك','Your name')}</label><input value={studentName} onChange={e => setStudentName(e.target.value)} maxLength={100} placeholder={t('اكتب اسمك هنا','Enter your name')}/><button className="live-primary" disabled={busy || !studentName.trim()} onClick={() => void join()}>{busy ? t('جاري الإرسال...','Sending...') : t('طلب الانضمام','Request to join')}</button>{error && <p className="live-error">{error}</p>}</section></section>;
  }

  if (mode === 'student' && room?.status === 'active' && !joined) {
    return <section className="live-page" dir={english ? 'ltr' : 'rtl'}><section className="live-panel live-join"><div className="live-brand">DARSANA <span>LIVE</span></div><div className="live-icon"><ShieldCheck/></div><h1>{t('الحصة بدأت بالفعل','This classroom has started')}</h1><p>{t('اكتب نفس الاسم الذي استخدمته عند طلب الانضمام للمتابعة.','Enter the same name you used when requesting access to continue.')}</p><label>{t('اسمك','Your name')}</label><input value={studentName} onChange={e => setStudentName(e.target.value)} maxLength={100} placeholder={t('اكتب اسمك هنا','Enter your name')}/><button className="live-primary" disabled={busy || !studentName.trim()} onClick={() => void join()}>{busy ? t('جاري التحقق...','Checking...') : t('متابعة الحصة','Continue to classroom')}</button>{error && <p className="live-error">{error}</p>}</section></section>;
  }

  return <section ref={focusContainerRef} className={'live-page' + (focusMode ? ' live-focus-mode' : '')} dir={english ? 'ltr' : 'rtl'}>
    <header className="live-header"><div><div className="live-brand">DARSANA <span>LIVE</span></div><small>{t('فصل مباشر بين المدرس والطالب','A private teacher–student classroom')}</small></div>{mode === 'teacher' && onBack && <button className="live-quiet" onClick={onBack}><ArrowLeft size={16}/>{t('رجوع','Back')}</button>}</header>
    {mode === 'student' && !room && <section className="live-panel live-join"><div className="live-brand">DARSANA <span>LIVE</span></div><p>{error || t('جاري التحقق من رابط الحصة...','Checking classroom link...')}</p></section>}
    {mode === 'teacher' && !room && <section className="live-panel live-create"><div className="live-icon"><Wifi/></div><h1>{t('ابدأ حصة مباشرة','Start a live classroom')}</h1><p>{t('أنشئ رابطًا خاصًا للطالب. الطالب يدخل باسمه بعد موافقتك، من غير ما يحتاج حساب.', 'Create a private link. Your student can request access with a name, without creating an account.')}</p><button className="live-primary" disabled={busy} onClick={() => void createSession()}>{busy ? t('جاري الإنشاء...','Creating...') : t('إنشاء رابط الحصة','Create classroom link')}</button>{error && <p className="live-error">{error}</p>}</section>}
    {room && <div className="live-layout">
      <section className="live-main-panel">
        <div className="live-room-heading"><div><span className="live-kicker">DARSANA / LIVE CLASSROOM</span><h1>{room.title}</h1><p>{room.status === 'waiting' ? t('في انتظار الطالب أو موافقتك على طلبه','Waiting for student or your approval') : room.status === 'active' ? t('الحصة نشطة','Classroom is active') : t('انتهت الحصة','Classroom ended')}</p></div><span className={'live-status ' + room.status}>{room.status === 'active' ? t('مباشر','LIVE') : room.status === 'ended' ? t('منتهية','ENDED') : t('بانتظار','WAITING')}</span></div>
        {mode === 'teacher' && room.invite_url && <div className="live-invite"><div><Link2 size={17}/><span>{room.invite_url}</span></div><button onClick={() => void copyInvite()}><Copy size={15}/>{t('نسخ الرابط','Copy link')}</button></div>}
        {mode === 'teacher' && room.student_name && room.status === 'waiting' && <div className="live-approval"><div><Users size={18}/><span><b>{room.student_name}</b><small>{t('يطلب الانضمام للحصة','Requests to join')}</small></span></div><div><button className="live-primary small" disabled={busy} onClick={() => void roomAction('approve')}><Check size={15}/>{t('موافقة','Approve')}</button><button className="live-danger small" disabled={busy} onClick={() => void roomAction('decline')}>{t('رفض','Decline')}</button></div></div>}
        {mode === 'student' && room.status === 'waiting' && joined && <div className="live-waiting"><ShieldCheck size={19}/>{t('طلبك عند المدرس. هنفتح الحصة أول ما يوافق.','Your request is with the teacher. The classroom will open after approval.')}</div>}
        {room.status === 'active' && <><div className="live-focus-board-area"><div className="live-focus-actions"><span>{t('وضع التركيز','Focus mode')}</span><button className="live-control" onClick={() => void toggleFocusMode()}>{focusMode ? <Minimize2 size={16}/> : <Maximize2 size={16}/>} {focusMode ? t('الخروج من وضع التركيز','Exit focus') : t('ملء الشاشة','Full screen')}</button></div>{mode === 'teacher' && <div className="live-teacher-board"><Whiteboard title={boardTitle} onBack={() => {}} english={english} plan={plan} onShareSnapshot={sharing ? undefined : publishBoardSnapshot} onRealtimeDraw={sendRealtimeBoardEvent} focusMode={focusMode} onToggleFocusMode={() => void toggleFocusMode()}/></div>}{mode === 'student' && !remoteVideoReady && <div className="live-board-view"><div className="live-board-label"><b>{t('سبورة المدرس','Teacher whiteboard')}</b><small>{t('عرض فقط','Read only')}</small></div><div className="live-board-canvas-wrap">{sharedBoardImage ? <img src={sharedBoardImage} alt={t('السبورة المباشرة','Live whiteboard')}/> : <p>{t('في انتظار تحديث السبورة من المدرس...','Waiting for the teacher to share the whiteboard...')}</p>}<canvas ref={studentBoardCanvasRef} className="live-board-realtime-canvas" aria-hidden="true"/></div></div>}</div><div className="live-video-grid"><div ref={remoteVideoCardRef} className={'live-video-card' + (remoteVideoFullscreen ? ' live-video-fullscreen' : '')}><video ref={remoteVideoRef} autoPlay playsInline/><span>{mode === 'student' && remoteVideoReady ? t('مشاركة شاشة المدرس','Teacher screen share') : t('مشاركة الطرف الآخر','Other participant')}</span>{mode === 'student' && remoteVideoReady && <button type="button" className="live-video-fullscreen-btn" onClick={() => void toggleRemoteVideoFullscreen()} aria-label={remoteVideoFullscreen ? t('الخروج من ملء الشاشة','Exit fullscreen') : t('تكبير مشاركة الشاشة','Maximize screen share')} title={remoteVideoFullscreen ? t('الخروج من ملء الشاشة','Exit fullscreen') : t('تكبير مشاركة الشاشة','Maximize screen share')}>{remoteVideoFullscreen ? <Minimize2 size={18}/> : <Maximize2 size={18}/>}</button>}{!remoteReady && <div className="live-video-placeholder"><VideoOff/><small>{t('في انتظار الصوت أو مشاركة الشاشة','Waiting for audio or screen sharing')}</small></div>}</div>{mode === 'teacher' && <div className="live-video-card local"><video ref={localVideoRef} autoPlay playsInline muted/><span>{t('مشاركة شاشتك','Your screen')}</span>{!sharing && <div className="live-video-placeholder"><MonitorUp/><small>{t('لم تبدأ مشاركة الشاشة','Screen sharing is off')}</small></div>}</div>}</div>
          <div className="live-controls">{!connected ? <button className="live-primary" disabled={busy} onClick={() => void connect()}><Mic size={16}/>{t('بدء الاتصال الصوتي','Connect audio')}</button> : <button className="live-control" onClick={toggleMic}>{muted ? <MicOff/> : <Mic/>}{muted ? t('فتح الميكروفون','Unmute') : t('كتم الميكروفون','Mute')}</button>}{mode === 'teacher' && screenShareSupport?.supported && (!sharing ? <button className="live-control" disabled={!connected} onClick={() => void startShare()}><MonitorUp/>{t('مشاركة الشاشة','Share screen')}</button> : <button className="live-control" onClick={stopShare}><MonitorUp/>{t('إيقاف مشاركة الشاشة','Stop screen sharing')}</button>)}<button className="live-danger" onClick={() => mode === 'teacher' ? void roomAction('end') : void request(invitePath + '/end', { method: 'POST' }).then(() => { setRoom(current => current ? { ...current, status: 'ended' } : current); cleanup(); }).catch(e => setError(e instanceof Error ? e.message : t('تعذر إنهاء الحصة','Could not end classroom')))}><PhoneOff/>{t('إنهاء الحصة','End classroom')}</button></div>
        </>}
        {mode === 'teacher' && room.status === 'active' && screenShareSupport && !screenShareSupport.supported && <p className="live-error">{t(screenShareSupport.reason, 'Full-screen sharing is not exposed by this browser or operating system. Try a supported desktop browser over HTTPS.')}</p>}
        {notice && <p className="live-notice">{notice}</p>}{error && <p className="live-error">{error}</p>}
        {room.status === 'ended' && <div className="live-ended"><PhoneOff/><b>{t('انتهت الحصة المباشرة','This classroom has ended')}</b>{mode === 'teacher' && <button className="live-primary" onClick={() => setRoom(null)}>{t('إنشاء حصة جديدة','Create another classroom')}</button>}</div>}
        <p className="live-security"><ShieldCheck size={14}/>{t('رابط مؤقت وعشوائي. لا تشارك الرابط إلا مع الطالب المقصود.','Temporary, unpredictable invite link. Share it only with the intended student.')}</p>
      </section>
      <aside className="live-chat-panel"><h2>{t('محادثة الحصة','Class chat')}</h2><div className="live-messages">{messages.map(message => <div className={'live-message ' + (message.mine ? 'mine' : '')} key={message.id}><small>{message.sender}</small><p>{message.text}</p></div>)}</div><form onSubmit={sendChat}><input value={chatText} onChange={e => setChatText(e.target.value)} maxLength={2000} placeholder={t('اكتب رسالة...','Write a message...')} disabled={!connected}/><button disabled={!connected || !chatText.trim()}><Send size={16}/></button></form></aside>
    </div>}
    <p className="live-footnote">{t('مشاركة الشاشة تعتمد على دعم المتصفح ونظام التشغيل. جودة الاتصال قد تحتاج إعداد TURN لبعض الشبكات.','Screen sharing depends on browser and OS support. Some networks may require TURN for reliable connectivity.')}</p>
  </section>;
}
