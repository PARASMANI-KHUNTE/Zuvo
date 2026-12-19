import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, RecordingPresets, useAudioRecorder } from 'expo-audio';
import * as ScreenCapture from 'expo-screen-capture';
import { NotesStrip } from '../components/NotesStrip';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { ModuleGuardView } from '../components/ModuleGuardView';
import { CHAT_QUICK_REACTIONS, ChatTheme, resolveChatTheme } from '@/constants/chatThemes';
import { ChatThemeModal } from '../components/ChatThemeModal';
import { VoiceNoteBubble } from '../components/VoiceNoteBubble';
import { DEV_BUILD_NOTICE, isNativeWebRtcAvailable } from '../utils/livekitCapability';
import { ZuvoTheme } from '@/constants/theme';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { excerpt, timeAgo } from '../utils/format';
import { safeImageUri } from '../utils/media';

interface Profile {
  id?: string;
  _id?: string;
  name?: string;
  username?: string;
  avatar?: string | null;
}

interface Conversation {
  _id: string;
  participants: Profile[];
  lastMessage?: { content?: string; createdAt?: string } | null;
  isGroup?: boolean;
  groupName?: string;
  theme?: ChatTheme;
  ephemeralMode?: 'off' | 'after_read' | '24h' | '7d';
  contextType?: 'general' | 'marketplace' | 'job' | 'org_support';
  contextRefId?: string | null;
  updatedAt?: string;
}

interface MessageAttachment {
  url: string;
  publicId?: string;
  fileType?: string;
}

interface MessageReaction {
  emoji: string;
  userId: string;
}

interface Message {
  _id: string;
  conversationId?: string;
  messageType?: 'text' | 'media' | 'voice' | 'system' | 'call_log' | 'offer' | 'booking';
  content?: string;
  metadata?: {
    listingId?: string;
    listingTitle?: string;
    amount?: number;
    currency?: string;
    bookingDates?: string;
    offerStatus?: 'pending' | 'accepted' | 'countered' | 'declined';
  };
  attachments?: MessageAttachment[];
  replyToMessageId?: string | null;
  replyPreview?: {
    content?: string;
    senderName?: string;
    messageType?: string;
  };
  reactions?: MessageReaction[];
  voiceMeta?: {
    durationSec?: number;
    waveform?: number[];
  };
  viewOnce?: boolean;
  consumed?: boolean;
  sender?: Profile | string;
  createdAt: string;
  pending?: boolean;
}

const senderIdOf = (sender?: Profile | string) =>
  typeof sender === 'string' ? sender : sender?.id || sender?._id;

export default function MessagesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ user?: string | string[] }>();
  const targetUserParam = Array.isArray(params.user) ? params.user[0] : params.user;
  const { user } = useAuth();
  const { socket } = useSocket();
  const { isModuleEnabled } = useWorkspace();
  const chatEnabled = isModuleEnabled('chat');
  const callsEnabled = isModuleEnabled('calls');
  const voiceNotesEnabled = isModuleEnabled('voice_notes');
  const currentUserId = user?.id;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [active, setActive] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [smartReplies, setSmartReplies] = useState<string[]>([]);
  const [groupModal, setGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberResults, setMemberResults] = useState<Profile[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<Profile[]>([]);
  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [actionMsgId, setActionMsgId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [nextViewOnce, setNextViewOnce] = useState(false);
  const [viewOnceReveal, setViewOnceReveal] = useState<{ url: string; content?: string } | null>(null);
  const [activeCall, setActiveCall] = useState<{ callId: string; callType: 'audio' | 'video'; peerLabel: string; status: string } | null>(null);
  const [incomingCall, setIncomingCall] = useState<{ callId: string; callType: 'audio' | 'video'; callerName: string } | null>(null);
  const [callMuted, setCallMuted] = useState(false);
  const recordStartedAt = useRef<number>(0);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const activeRef = useRef<Conversation | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<FlatList<Message>>(null);
  const openedTargetRef = useRef<string | null>(null);

  const fetchConversations = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await api.get('/api/v1/chat/conversations');
      const data = res.data?.data;
      setConversations(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load your conversations.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  React.useEffect(() => {
    activeRef.current = active;
  }, [active]);

  React.useEffect(() => {
    if (!groupModal) return;
    const q = memberSearch.trim();
    if (q.length < 2) {
      setMemberResults([]);
      return;
    }
    const timer = setTimeout(() => {
      api.get(`/api/v1/search?q=${encodeURIComponent(q)}&type=users&limit=8`)
        .then((res) => {
          const list = res.data?.data?.users || [];
          setMemberResults(list.filter((u: Profile) => (u.id || u._id) !== currentUserId));
        })
        .catch(() => setMemberResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [groupModal, memberSearch, currentUserId]);

  React.useEffect(() => () => {
    if (typingTimer.current) {
      clearTimeout(typingTimer.current);
    }
  }, []);

  // Realtime chat: join the active room and merge incoming messages.
  React.useEffect(() => {
    if (!socket) return;

    const handleIncomingMessage = (incoming: Message) => {
      const current = activeRef.current;
      if (!current || incoming?.conversationId !== current._id) return;

      setMessages(prev => {
        const existingIdx = prev.findIndex(message => message._id === incoming._id);
        if (existingIdx !== -1) {
          const updated = [...prev];
          updated[existingIdx] = { ...updated[existingIdx], ...incoming };
          return updated;
        }

        const senderId = senderIdOf(incoming.sender);
        const withoutPending = senderId && senderId === currentUserId
          ? prev.filter(message => !(message.pending && message.content === incoming.content))
          : prev;

        return [...withoutPending, incoming];
      });
      setTypingUser(null);

      if (incoming.content) {
        updateConversationPreview(current._id, incoming.content);
      }
    };

    const handleTyping = (data: { conversationId?: string; userId?: string; isTyping?: boolean }) => {
      const current = activeRef.current;
      if (!current || data?.conversationId !== current._id || data.userId === currentUserId) return;
      setTypingUser(data.isTyping ? data.userId || 'someone' : null);
    };

    const handleSocketError = (payload: { message?: string }) => {
      setMessages(prev => prev.filter(message => !message.pending));
      if (payload?.message) setError(payload.message);
    };

    const handleConnect = () => {
      const current = activeRef.current;
      if (current) socket.emit('chat:join', current._id);
    };

    const handleThemeUpdated = (payload: { conversationId?: string; theme?: ChatTheme }) => {
      if (!payload?.conversationId || !payload?.theme) return;
      setConversations((prev) =>
        prev.map((c) => (c._id === payload.conversationId ? { ...c, theme: payload.theme } : c))
      );
      if (activeRef.current?._id === payload.conversationId) {
        const nextActive = { ...activeRef.current, theme: payload.theme };
        activeRef.current = nextActive;
        setActive(nextActive);
      }
    };

    const handleReaction = (payload: { conversationId?: string; messageId?: string; reactions?: MessageReaction[] }) => {
      if (!payload?.messageId || payload.conversationId !== activeRef.current?._id) return;
      setMessages((prev) =>
        prev.map((m) => (m._id === payload.messageId ? { ...m, reactions: payload.reactions || [] } : m))
      );
    };

    const handleViewOnceOpened = (payload: { conversationId?: string; messageId?: string }) => {
      if (!payload?.messageId || payload.conversationId !== activeRef.current?._id) return;
      setMessages((prev) =>
        prev.map((m) => (m._id === payload.messageId ? { ...m, consumed: true, attachments: [] } : m))
      );
    };

    const handleCallRinging = (payload: any) => {
      setIncomingCall({
        callId: payload.callId,
        callType: payload.callType === 'video' ? 'video' : 'audio',
        callerName: payload.caller?.name || payload.caller?.username || 'Incoming Call',
      });
    };
    const handleCallAccepted = () => {
      setActiveCall((prev) => (prev ? { ...prev, status: 'active' } : prev));
    };
    const handleCallEnded = (payload: any) => {
      setIncomingCall((prev) => (prev?.callId === payload?.callId ? null : prev));
      setActiveCall((prev) => (prev?.callId === payload?.callId ? null : prev));
    };

    socket.on('chat:message', handleIncomingMessage);
    socket.on('chat:typing', handleTyping);
    socket.on('chat:theme_updated', handleThemeUpdated);
    socket.on('chat:reaction', handleReaction);
    socket.on('chat:view_once_opened', handleViewOnceOpened);
    socket.on('call:ringing', handleCallRinging);
    socket.on('call:accepted', handleCallAccepted);
    socket.on('call:ended', handleCallEnded);
    socket.on('error', handleSocketError);
    socket.on('connect', handleConnect);

    if (socket.connected && activeRef.current) {
      socket.emit('chat:join', activeRef.current._id);
    }

    return () => {
      socket.off('chat:message', handleIncomingMessage);
      socket.off('chat:typing', handleTyping);
      socket.off('chat:theme_updated', handleThemeUpdated);
      socket.off('chat:reaction', handleReaction);
      socket.off('chat:view_once_opened', handleViewOnceOpened);
      socket.off('call:ringing', handleCallRinging);
      socket.off('call:accepted', handleCallAccepted);
      socket.off('call:ended', handleCallEnded);
      socket.off('error', handleSocketError);
      socket.off('connect', handleConnect);
    };
  }, [socket, currentUserId]);

  React.useEffect(() => {
    if (!active?._id || !active.ephemeralMode || active.ephemeralMode === 'off') return;
    const convId = active._id;
    const sub = ScreenCapture.addScreenshotListener(() => {
      api.post(`/api/v1/chat/conversations/${convId}/screenshot`).catch(() => {});
    });
    return () => {
      sub?.remove?.();
    };
  }, [active?._id, active?.ephemeralMode]);

  const stopTyping = () => {
    if (typingTimer.current) {
      clearTimeout(typingTimer.current);
      typingTimer.current = null;
    }
    if (socket && activeRef.current) {
      socket.emit('chat:typing', { conversationId: activeRef.current._id, isTyping: false });
    }
  };

  const updateConversationPreview = (conversationId: string, content: string) => {
    const now = new Date().toISOString();
    setConversations(prev => prev.map(conversation =>
      conversation._id === conversationId
        ? { ...conversation, lastMessage: { content, createdAt: now }, updatedAt: now }
        : conversation
    ));
  };

  const openConversation = useCallback(async (conversation: Conversation) => {
    const previous = activeRef.current;
    if (socket && previous && previous._id !== conversation._id) {
      socket.emit('chat:leave', previous._id);
    }

    activeRef.current = conversation;
    setActive(conversation);
    setMessages([]);
    setMessagesLoading(true);
    setTypingUser(null);
    setError(null);

    if (socket) {
      socket.emit('chat:join', conversation._id);
    }

    try {
      const res = await api.get(`/api/v1/chat/messages/${conversation._id}?page=1&limit=50`);
      const data = res.data?.data;
      setMessages(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load messages.');
    } finally {
      setMessagesLoading(false);
    }
  }, [socket]);

  React.useEffect(() => {
    if (!targetUserParam || openedTargetRef.current === targetUserParam) return;
    openedTargetRef.current = targetUserParam;
    api.get(`/api/v1/chat/conversation/user/${encodeURIComponent(targetUserParam)}`)
      .then((res) => {
        const conv: Conversation | undefined = res.data?.data;
        if (!conv?._id) return;
        setConversations(prev => (prev.some(c => c._id === conv._id) ? prev : [conv, ...prev]));
        openConversation(conv);
      })
      .catch((err: any) => {
        setError(err?.response?.data?.message || 'Could not open direct message.');
      });
  }, [targetUserParam, openConversation]);

  const closeConversation = () => {
    stopTyping();
    if (socket && activeRef.current) {
      socket.emit('chat:leave', activeRef.current._id);
    }
    activeRef.current = null;
    setActive(null);
    setTypingUser(null);
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (!socket || !activeRef.current) return;

    socket.emit('chat:typing', {
      conversationId: activeRef.current._id,
      isTyping: value.trim().length > 0,
    });

    if (typingTimer.current) {
      clearTimeout(typingTimer.current);
    }
    typingTimer.current = setTimeout(() => {
      if (activeRef.current) {
        socket.emit('chat:typing', { conversationId: activeRef.current._id, isTyping: false });
      }
    }, 1500);
  };

  const handleSelectTheme = async (patch: Partial<ChatTheme>) => {
    if (!active) return;
    try {
      const res = await api.put(`/api/v1/chat/conversations/${active._id}/theme`, patch);
      const data = res.data?.data;
      if (data?.theme) {
        setConversations((prev) => prev.map((c) => (c._id === active._id ? { ...c, theme: data.theme } : c)));
        const nextActive = { ...active, theme: data.theme };
        activeRef.current = nextActive;
        setActive(nextActive);
      }
      if (data?.systemMessage) {
        setMessages((prev) =>
          prev.some((m) => m._id === data.systemMessage._id) ? prev : [...prev, data.systemMessage]
        );
      }
      showToast(`Chat theme: ${patch.name || 'Updated'}`, 'success');
    } catch {
      showToast('Could not update chat theme.', 'error');
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!currentUserId) return;
    setActionMsgId(null);
    setMessages((prev) =>
      prev.map((m) => {
        if (m._id !== messageId) return m;
        const curr = Array.isArray(m.reactions) ? m.reactions : [];
        const mine = curr.find((r) => String(r.userId) === String(currentUserId));
        const next = curr.filter((r) => String(r.userId) !== String(currentUserId));
        if (!mine || mine.emoji !== emoji) {
          next.push({ emoji, userId: String(currentUserId) });
        }
        return { ...m, reactions: next };
      })
    );
    try {
      const res = await api.post(`/api/v1/chat/messages/${messageId}/react`, { emoji });
      const synced = res.data?.data?.reactions;
      if (Array.isArray(synced)) {
        setMessages((prev) => prev.map((m) => (m._id === messageId ? { ...m, reactions: synced } : m)));
      }
    } catch {
      // keep silent rollback on next refresh
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (!active) return;
    if (isRecording) {
      setIsRecording(false);
      try {
        await audioRecorder.stop();
        const uri = audioRecorder.uri;
        if (!uri) return;
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartedAt.current) / 1000));
        const formData = new FormData();
        formData.append('file', { uri, name: 'voice.m4a', type: 'audio/mp4' } as any);
        const up = await api.post('/api/v1/media/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const uploaded = up.data?.data;
        if (uploaded?.url) {
          const voiceMeta = {
            durationSec,
            waveform: [0.35, 0.7, 0.5, 0.9, 0.6, 0.4, 0.85, 0.6, 0.75, 0.4, 0.65, 0.5],
          };
          const attachments = [{ url: uploaded.url, publicId: uploaded.publicId, fileType: 'audio' }];
          const sent = await api.post('/api/v1/chat/message', {
            conversationId: active._id,
            content: 'Voice note',
            messageType: 'voice',
            attachments,
            voiceMeta,
          });
          const created: Message | undefined = sent.data?.data;
          if (created) {
            setMessages((prev) => (prev.some((m) => m._id === created._id) ? prev : [...prev, created]));
            updateConversationPreview(active._id, 'Voice note');
          }
        }
      } catch {
        showToast('Could not send voice note.', 'error');
      }
      return;
    }

    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) {
      showToast('Microphone permission is required for voice notes.', 'error');
      return;
    }
    try {
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      recordStartedAt.current = Date.now();
      setIsRecording(true);
    } catch {
      showToast('Unable to start audio recording.', 'error');
    }
  };

  const handleSend = async () => {
    const content = draft.trim();
    if (!content || !active || sending) return;

    stopTyping();
    setDraft('');
    const replyPayload = replyingTo?._id
      ? {
          replyToMessageId: replyingTo._id,
          replyPreview: {
            content:
              replyingTo.content || (replyingTo.messageType === 'voice' ? 'Voice note' : 'Attachment'),
            senderName:
              (typeof replyingTo.sender === 'object' ? replyingTo.sender?.name || replyingTo.sender?.username : undefined) ||
              'Message',
            messageType: replyingTo.messageType || 'text',
          },
        }
      : undefined;
    setReplyingTo(null);
    updateConversationPreview(active._id, content);

    // Prefer the realtime channel so both participants see the message instantly.
    if (socket?.connected) {
      const optimistic: Message = {
        _id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        conversationId: active._id,
        content,
        sender: currentUserId,
        ...(replyPayload || {}),
        reactions: [],
        createdAt: new Date().toISOString(),
        pending: true,
      };
      setMessages(prev => [...prev, optimistic]);
      socket.emit('chat:message', {
        conversationId: active._id,
        content,
        ...(replyPayload || {}),
      });
      return;
    }

    // Fallback for offline sockets: persist over HTTP.
    setSending(true);
    try {
      const res = await api.post('/api/v1/chat/message', {
        conversationId: active._id,
        content,
        ...(replyPayload?.replyToMessageId ? { replyToMessageId: replyPayload.replyToMessageId } : {}),
      });
      const created: Message | undefined = res.data?.data;
      if (created) setMessages(prev => [...prev, created]);
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Message failed to send.';
      setError(msg);
    } finally {
      setSending(false);
    }
  };

  const titleFor = (conversation: Conversation) => {
    if (conversation.isGroup) return conversation.groupName || 'Group chat';
    const other = conversation.participants.find(p => (p.id || p._id) !== currentUserId) || conversation.participants[0];
    return other?.name || other?.username || 'Conversation';
  };

  const avatarFor = (conversation: Conversation): string | null => {
    if (conversation.isGroup) return null;
    const other = conversation.participants.find(p => (p.id || p._id) !== currentUserId) || conversation.participants[0];
    return safeImageUri(other?.avatar) || null;
  };

  const renderConversation = ({ item }: { item: Conversation }) => {
    const name = titleFor(item);
    const avatar = avatarFor(item);
    return (
      <TouchableOpacity style={styles.convItem} onPress={() => openConversation(item)} activeOpacity={0.7}>
        <View style={styles.convAvatar}>
          {avatar ? (
            <Image source={{ uri: avatar }} style={styles.convAvatarImage} />
          ) : (
            <Text style={styles.convAvatarText}>{name.charAt(0).toUpperCase()}</Text>
          )}
        </View>
        <View style={styles.convBody}>
          <View style={styles.convTopRow}>
            <Text style={styles.convName} numberOfLines={1}>{name}</Text>
            <Text style={styles.convTime}>{timeAgo(item.lastMessage?.createdAt || item.updatedAt)}</Text>
          </View>
          <Text style={styles.convPreview} numberOfLines={1}>
            {item.lastMessage?.content ? excerpt(item.lastMessage.content, 70) : 'No messages yet'}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const activeTheme = resolveChatTheme(active?.theme);

  const renderMessage = ({ item }: { item: Message }) => {
    if (item.messageType === 'system') {
      return (
        <View style={{ alignItems: 'center', marginVertical: 8 }}>
          <View style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
            <Text style={{ color: '#D4D4D8', fontSize: 11 }}>{item.content}</Text>
          </View>
        </View>
      );
    }

    const senderId = senderIdOf(item.sender);
    const isMine = !!senderId && senderId === currentUserId;
    const senderName = typeof item.sender === 'object' ? item.sender?.name : undefined;
    const bubbleBg = isMine ? activeTheme.senderBubbleColor : activeTheme.receiverBubbleColor;
    const bubbleTextColor = isMine ? activeTheme.senderTextColor : activeTheme.receiverTextColor;
    const counts = (item.reactions || []).reduce<Record<string, { count: number; mine: boolean }>>((acc, r) => {
      if (!r?.emoji) return acc;
      if (!acc[r.emoji]) acc[r.emoji] = { count: 0, mine: false };
      acc[r.emoji].count += 1;
      if (String(r.userId) === String(currentUserId)) acc[r.emoji].mine = true;
      return acc;
    }, {});

    return (
      <View style={[styles.bubbleRow, isMine ? styles.bubbleRowMine : styles.bubbleRowTheirs, { flexDirection: 'column', alignItems: isMine ? 'flex-end' : 'flex-start' }]}>
        <TouchableOpacity
          activeOpacity={0.88}
          onLongPress={() => {
            if (item._id && !item._id.startsWith('local-')) {
              setActionMsgId((prev) => (prev === item._id ? null : item._id));
            }
          }}
          style={[
            styles.bubble,
            { backgroundColor: bubbleBg },
            item.pending && styles.bubblePending,
          ]}
        >
          {!isMine && senderName ? <Text style={[styles.bubbleSender, { color: bubbleTextColor, opacity: 0.7 }]}>{senderName}</Text> : null}
          {item.replyPreview?.content ? (
            <View style={{ marginBottom: 6, paddingLeft: 8, borderLeftWidth: 2, borderColor: bubbleTextColor, opacity: 0.85 }}>
              <Text style={{ fontSize: 10, fontWeight: '700', color: bubbleTextColor }}>{item.replyPreview.senderName || 'Reply'}</Text>
              <Text numberOfLines={1} style={{ fontSize: 11, color: bubbleTextColor }}>{item.replyPreview.content}</Text>
            </View>
          ) : null}
          {(item.messageType === 'offer' || item.messageType === 'booking') && item.metadata ? (
            <View style={{ padding: 10, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.22)', marginBottom: 6, gap: 4 }}>
              <Text style={{ color: '#FBBF24', fontSize: 10, fontWeight: '800' }}>
                {item.messageType === 'offer' ? 'MARKETPLACE OFFER' : 'BOOKING REQUEST'} · {(item.metadata.offerStatus || 'pending').toUpperCase()}
              </Text>
              <Text style={{ color: bubbleTextColor, fontSize: 16, fontWeight: '800' }}>
                {item.metadata.currency || 'USD'} {item.metadata.amount}
              </Text>
              {item.metadata.listingTitle ? (
                <Text style={{ color: bubbleTextColor, fontSize: 12, opacity: 0.9 }}>{item.metadata.listingTitle}</Text>
              ) : null}
              {item.metadata.offerStatus === 'pending' && !isMine ? (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                  <TouchableOpacity
                    style={{ flex: 1, paddingVertical: 6, borderRadius: 8, backgroundColor: '#10B981', alignItems: 'center' }}
                    onPress={async () => {
                      try {
                        await api.patch(`/api/v1/marketplace/offers/${item._id}`, { action: 'accepted' });
                        setMessages(prev => prev.map(m => (m._id === item._id ? { ...m, metadata: { ...m.metadata, offerStatus: 'accepted' } } : m)));
                        showToast('Offer accepted!', 'success');
                      } catch (err: any) {
                        showToast(err?.response?.data?.message || 'Failed to accept offer', 'error');
                      }
                    }}
                  >
                    <Text style={{ color: '#000', fontSize: 11, fontWeight: '800' }}>Accept</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{ flex: 1, paddingVertical: 6, borderRadius: 8, backgroundColor: '#EF4444', alignItems: 'center' }}
                    onPress={async () => {
                      try {
                        await api.patch(`/api/v1/marketplace/offers/${item._id}`, { action: 'declined' });
                        setMessages(prev => prev.map(m => (m._id === item._id ? { ...m, metadata: { ...m.metadata, offerStatus: 'declined' } } : m)));
                        showToast('Offer declined', 'info');
                      } catch (err: any) {
                        showToast(err?.response?.data?.message || 'Failed to decline offer', 'error');
                      }
                    }}
                  >
                    <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '800' }}>Decline</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : null}

          {item.viewOnce ? (
            item.consumed ? (
              <Text style={[styles.bubbleTime, { color: bubbleTextColor, fontStyle: 'italic' }]}>
                Opened view-once media
              </Text>
            ) : (
              <TouchableOpacity
                onPress={async () => {
                  if (isMine) {
                    showToast('Sent 1x photo', 'info');
                    return;
                  }
                  try {
                    const res = await api.post(`/api/v1/chat/messages/${item._id}/view-once`);
                    const url = res.data?.data?.attachments?.[0]?.url;
                    setMessages((prev) =>
                      prev.map((m) => (m._id === item._id ? { ...m, consumed: true, attachments: [] } : m))
                    );
                    if (url) setViewOnceReveal({ url, content: res.data?.data?.content });
                  } catch {
                    showToast('View-once media already opened', 'info');
                  }
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 10,
                  backgroundColor: 'rgba(0,0,0,0.2)',
                }}
              >
                <Ionicons name="flame-outline" size={16} color="#F59E0B" />
                <Text style={{ color: bubbleTextColor, fontSize: 12, fontWeight: '700' }}>
                  {isMine ? 'Sent 1x Photo' : 'Tap to View Once'}
                </Text>
              </TouchableOpacity>
            )
          ) : (
            <>
              {Array.isArray(item.attachments) && item.attachments.length > 0 ? (
                <View style={{ gap: 6, marginBottom: item.content ? 6 : 0 }}>
                  {item.attachments.map((att, idx) =>
                    att?.url ? (
                      att.fileType === 'audio' || item.messageType === 'voice' ? (
                        <VoiceNoteBubble
                          key={att.publicId || `${item._id}-voice-${idx}`}
                          url={att.url}
                          durationSec={item.voiceMeta?.durationSec}
                          waveform={item.voiceMeta?.waveform}
                          textColor={bubbleTextColor}
                          isMine={isMine}
                        />
                      ) : att.fileType === 'image' || !att.fileType ? (
                        <Image
                          key={att.publicId || `${item._id}-att-${idx}`}
                          source={{ uri: att.url }}
                          style={{ width: 200, height: 150, borderRadius: 10 }}
                          resizeMode="cover"
                        />
                      ) : (
                        <Text key={att.publicId || `${item._id}-att-${idx}`} style={[styles.bubbleText, { color: bubbleTextColor }]}>
                          Attachment
                        </Text>
                      )
                    ) : null
                  )}
                </View>
              ) : null}
              {item.content ? <Text style={[styles.bubbleText, { color: bubbleTextColor }]}>{item.content}</Text> : null}
            </>
          )}
          <Text style={[styles.bubbleTime, { color: bubbleTextColor, opacity: 0.7 }]}>
            {item.pending ? 'sending…' : timeAgo(item.createdAt)}
          </Text>
        </TouchableOpacity>

        {actionMsgId === item._id && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, backgroundColor: '#18181B', borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
            {CHAT_QUICK_REACTIONS.map((emoji) => (
              <TouchableOpacity key={emoji} onPress={() => handleToggleReaction(item._id, emoji)}>
                <Text style={{ fontSize: 16 }}>{emoji}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              onPress={() => {
                setReplyingTo(item);
                setActionMsgId(null);
              }}
              style={{ marginLeft: 4, paddingLeft: 6, borderLeftWidth: 1, borderColor: 'rgba(255,255,255,0.15)' }}
            >
              <Ionicons name="arrow-undo-outline" size={16} color="#FAFAFA" />
            </TouchableOpacity>
          </View>
        )}

        {Object.keys(counts).length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
            {Object.entries(counts).map(([emoji, info]) => (
              <TouchableOpacity
                key={emoji}
                onPress={() => handleToggleReaction(item._id, emoji)}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                  borderRadius: 10,
                  borderWidth: 1,
                  backgroundColor: info.mine ? 'rgba(16,185,129,0.2)' : 'rgba(0,0,0,0.45)',
                  borderColor: info.mine ? '#10B981' : 'rgba(255,255,255,0.12)',
                }}
              >
                <Text style={{ color: '#FAFAFA', fontSize: 11 }}>
                  {emoji} {info.count > 1 ? info.count : ''}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    );
  };

  if (!chatEnabled) {
    return <ModuleGuardView moduleId="chat" />;
  }

  if (active) {
    return (
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: activeTheme.wallpaperValue }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <StatusBar style="light" />
        <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 24) }]}>
          <TouchableOpacity style={styles.headerBtn} onPress={closeConversation}>
            <Ionicons name="arrow-back" size={22} color={ZuvoTheme.primary} />
          </TouchableOpacity>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle} numberOfLines={1}>{titleFor(active)}</Text>
            <Text style={styles.headerSubtitle}>
              {typingUser ? 'typing…' : active.isGroup ? 'Group' : 'Direct message'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <TouchableOpacity style={styles.headerBtn} onPress={() => setThemeModalVisible(true)}>
              <Ionicons name="color-palette-outline" size={20} color={activeTheme.accentColor} />
            </TouchableOpacity>
            {callsEnabled && (
              <>
                <TouchableOpacity
                  style={styles.headerBtn}
                  onPress={async () => {
                    try {
                      const res = await api.post('/api/v1/calls/initiate', { conversationId: active._id, callType: 'audio' });
                      const c = res.data?.data?.call;
                      if (c) setActiveCall({ callId: c._id, callType: 'audio', peerLabel: titleFor(active), status: 'ringing' });
                    } catch (err: any) {
                      showToast(err?.response?.data?.message || 'Could not start voice call.', 'error');
                    }
                  }}
                >
                  <Ionicons name="call-outline" size={19} color={ZuvoTheme.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.headerBtn}
                  onPress={async () => {
                    try {
                      const res = await api.post('/api/v1/calls/initiate', { conversationId: active._id, callType: 'video' });
                      const c = res.data?.data?.call;
                      if (c) setActiveCall({ callId: c._id, callType: 'video', peerLabel: titleFor(active), status: 'ringing' });
                    } catch (err: any) {
                      showToast(err?.response?.data?.message || 'Could not start video call.', 'error');
                    }
                  }}
                >
                  <Ionicons name="videocam-outline" size={20} color={ZuvoTheme.primary} />
                </TouchableOpacity>
              </>
            )}
            {!active.isGroup ? (
              <TouchableOpacity
                style={styles.headerBtn}
                onPress={() => {
                  const other = active.participants.find(p => (p.id || p._id) !== currentUserId) || active.participants[0];
                  const targetId = other?.id || other?._id;
                  if (!targetId) return;
                  Alert.alert('Chat Options', titleFor(active), [
                    { text: 'Cancel', style: 'cancel' },
                    ...(other?.username ? [{
                      text: 'View Profile',
                      onPress: () => router.push(`/profile/${other.username}` as any),
                    }] : []),
                    {
                      text: `Disappearing (${active.ephemeralMode || 'off'})`,
                      onPress: () => {
                        Alert.alert('Disappearing Messages', 'Select auto-delete timer', [
                          { text: 'Cancel', style: 'cancel' },
                          ...(['off', 'after_read', '24h', '7d'] as const).map((mode) => ({
                            text: mode.replace('_', ' '),
                            onPress: async () => {
                              const res = await api.put(`/api/v1/chat/conversations/${active._id}/ephemeral`, { ephemeralMode: mode }).catch(() => null);
                              if (res?.data?.data?.ephemeralMode) {
                                const nextConv = { ...active, ephemeralMode: res.data.data.ephemeralMode };
                                activeRef.current = nextConv;
                                setActive(nextConv);
                              }
                            },
                          })),
                        ]);
                      },
                    },
                    {
                      text: 'Mute / Unmute',
                      onPress: async () => {
                        const res = await api.post('/api/v1/interactions/mute', { userId: targetId }).catch(() => null);
                        if (res) Alert.alert('Updated', res.data?.muted ? 'User muted.' : 'User unmuted.');
                      },
                    },
                    {
                      text: 'Block / Unblock',
                      style: 'destructive' as const,
                      onPress: async () => {
                        const res = await api.post('/api/v1/interactions/block', { userId: targetId }).catch(() => null);
                        if (res?.data?.blocked) {
                          closeConversation();
                          fetchConversations(true);
                        }
                      },
                    },
                  ]);
                }}
              >
                <Ionicons name="ellipsis-vertical" size={18} color={ZuvoTheme.primary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {messagesLoading ? (
          <View style={styles.messageList}>
            <SkeletonLoader count={4} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={item => item._id}
            renderItem={renderMessage}
            contentContainerStyle={styles.messageList}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View style={styles.center}>
                <Text style={styles.emptySub}>Say hello — this is the start of the conversation.</Text>
              </View>
            }
          />
        )}

        {error ? <Text style={styles.chatError}>{error}</Text> : null}

        {smartReplies.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 14, paddingBottom: 6 }}>
            {smartReplies.map((r, i) => (
              <TouchableOpacity
                key={i}
                onPress={() => {
                  setDraft(r);
                  setSmartReplies([]);
                }}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: '#064e3b' }}
              >
                <Text style={{ color: '#6ee7b7', fontSize: 12 }}>{r}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {replyingTo ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#18181B', borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#10B981', fontSize: 11, fontWeight: '700' }}>
                Replying to {typeof replyingTo.sender === 'object' ? replyingTo.sender?.name || 'Message' : 'Message'}
              </Text>
              <Text numberOfLines={1} style={{ color: '#D4D4D8', fontSize: 12 }}>
                {replyingTo.content || 'Voice note / Attachment'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setReplyingTo(null)}>
              <Ionicons name="close" size={18} color="#A1A1AA" />
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.composer}>
          <TouchableOpacity
            onPress={() => setNextViewOnce((v) => !v)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: nextViewOnce ? '#F59E0B' : 'rgba(255,255,255,0.12)',
              backgroundColor: nextViewOnce ? 'rgba(245,158,11,0.18)' : 'transparent',
            }}
          >
            <Text style={{ color: nextViewOnce ? '#FCD34D' : ZuvoTheme.secondary, fontSize: 11, fontWeight: '700' }}>1x</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={async () => {
              if (!active) return;
              const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
              if (!perm.granted) return;
              const pick = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
              if (pick.canceled || !pick.assets[0]) return;
              try {
                const asset = pick.assets[0];
                const formData = new FormData();
                formData.append('file', { uri: asset.uri, name: 'chat.jpg', type: 'image/jpeg' } as any);
                const up = await api.post('/api/v1/media/upload', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
                const uploaded = up.data?.data;
                if (uploaded?.url) {
                  const wasViewOnce = nextViewOnce;
                  setNextViewOnce(false);
                  const sent = await api.post('/api/v1/chat/message', {
                    conversationId: active._id,
                    content: wasViewOnce ? 'View-once photo' : 'Sent an image',
                    viewOnce: wasViewOnce,
                    attachments: [{ url: uploaded.url, publicId: uploaded.publicId, fileType: uploaded.resourceType || 'image' }],
                  });
                  const created: Message | undefined = sent.data?.data;
                  if (created) {
                    setMessages(prev => (prev.some(m => m._id === created._id) ? prev : [...prev, created]));
                    updateConversationPreview(active._id, created.content || 'Sent an image');
                  }
                }
              } catch {
                showToast('Could not send image.', 'error');
              }
            }}
            style={{ padding: 6 }}
          >
            <Ionicons name="image-outline" size={20} color={ZuvoTheme.secondary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={async () => {
              if (!active?._id) return;
              try {
                const res = await api.get(`/api/v1/chat/messages/${active._id}/smart-replies`);
                const replies = res.data?.data?.replies ?? res.data?.replies ?? [];
                setSmartReplies(Array.isArray(replies) ? replies : []);
              } catch {
                showToast('Could not load suggested replies right now.', 'error');
              }
            }}
            style={{ padding: 6 }}
          >
            <Ionicons name="sparkles" size={18} color={ZuvoTheme.success} />
          </TouchableOpacity>
          {voiceNotesEnabled ? (
            <TouchableOpacity
              onPress={handleToggleVoiceRecord}
              style={{
                padding: 7,
                borderRadius: 16,
                backgroundColor: isRecording ? 'rgba(239,68,68,0.22)' : 'transparent',
              }}
            >
              <Ionicons
                name={isRecording ? 'stop-circle' : 'mic-outline'}
                size={21}
                color={isRecording ? ZuvoTheme.danger : ZuvoTheme.secondary}
              />
            </TouchableOpacity>
          ) : null}
          <TextInput
            style={styles.composerInput}
            placeholder={isRecording ? 'Recording voice note…' : 'Message...'}
            placeholderTextColor={ZuvoTheme.muted}
            value={draft}
            onChangeText={handleDraftChange}
            multiline
            editable={!isRecording}
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!draft.trim() || sending || isRecording) && styles.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!draft.trim() || sending || isRecording}
          >
            {sending ? (
              <ActivityIndicator size="small" color={ZuvoTheme.primaryForeground} />
            ) : (
              <Ionicons name="send" size={18} color={ZuvoTheme.primaryForeground} />
            )}
          </TouchableOpacity>
        </View>
        <ChatThemeModal
          visible={themeModalVisible}
          currentTheme={activeTheme}
          onClose={() => setThemeModalVisible(false)}
          onSelect={handleSelectTheme}
        />
        <Modal visible={Boolean(viewOnceReveal)} transparent animationType="fade" onRequestClose={() => setViewOnceReveal(null)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
            <TouchableOpacity style={{ position: 'absolute', top: 52, right: 20 }} onPress={() => setViewOnceReveal(null)}>
              <Ionicons name="close" size={28} color="#FFFFFF" />
            </TouchableOpacity>
            {viewOnceReveal?.url ? (
              <Image source={{ uri: viewOnceReveal.url }} style={{ width: '100%', height: '70%', borderRadius: 16 }} resizeMode="contain" />
            ) : null}
          </View>
        </Modal>

        <Modal visible={Boolean(incomingCall || activeCall)} transparent animationType="slide" onRequestClose={() => {}}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 24 }}>
            <View style={{ backgroundColor: ZuvoTheme.surface, borderRadius: 20, padding: 22, borderWidth: 1, borderColor: ZuvoTheme.borderStrong, gap: 14, alignItems: 'center' }}>
              <Ionicons name={(incomingCall?.callType || activeCall?.callType) === 'video' ? 'videocam' : 'call'} size={36} color="#10B981" />
              <Text style={{ color: ZuvoTheme.primary, fontSize: 18, fontWeight: '800' }}>
                {incomingCall ? incomingCall.callerName : activeCall?.peerLabel}
              </Text>
              <Text style={{ color: '#34D399', fontSize: 13 }}>
                {incomingCall
                  ? `Incoming ${incomingCall.callType} call…`
                  : `${activeCall?.callType} call · ${activeCall?.status}`}
              </Text>
              {!isNativeWebRtcAvailable() ? (
                <Text style={{ color: '#FDE68A', fontSize: 11, textAlign: 'center' }}>{DEV_BUILD_NOTICE}</Text>
              ) : null}
              {incomingCall ? (
                <View style={{ flexDirection: 'row', gap: 12, width: '100%' }}>
                  <TouchableOpacity
                    style={{ flex: 1, paddingVertical: 12, borderRadius: 12, backgroundColor: '#EF4444', alignItems: 'center' }}
                    onPress={async () => {
                      const cid = incomingCall.callId;
                      setIncomingCall(null);
                      await api.post(`/api/v1/calls/${cid}/end`, { reason: 'declined' }).catch(() => null);
                    }}
                  >
                    <Text style={{ color: '#FFF', fontWeight: '700' }}>Decline</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{ flex: 1, paddingVertical: 12, borderRadius: 12, backgroundColor: '#10B981', alignItems: 'center' }}
                    onPress={async () => {
                      const target = incomingCall;
                      setIncomingCall(null);
                      await api.post(`/api/v1/calls/${target.callId}/accept`).catch(() => null);
                      setActiveCall({ callId: target.callId, callType: target.callType, peerLabel: target.callerName, status: 'active' });
                    }}
                  >
                    <Text style={{ color: '#000', fontWeight: '700' }}>Accept</Text>
                  </TouchableOpacity>
                </View>
              ) : activeCall ? (
                <View style={{ flexDirection: 'row', gap: 14 }}>
                  <TouchableOpacity
                    style={{ padding: 14, borderRadius: 99, backgroundColor: callMuted ? '#EF4444' : ZuvoTheme.surfaceElevated }}
                    onPress={() => setCallMuted((m) => !m)}
                  >
                    <Ionicons name={callMuted ? 'mic-off' : 'mic'} size={22} color="#FFF" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={{ padding: 14, borderRadius: 99, backgroundColor: '#EF4444' }}
                    onPress={async () => {
                      const cid = activeCall.callId;
                      setActiveCall(null);
                      await api.post(`/api/v1/calls/${cid}/end`, { reason: 'ended' }).catch(() => null);
                    }}
                  >
                    <Ionicons name="call" size={22} color="#FFF" />
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 24) }]}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={ZuvoTheme.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Messages</Text>
        <TouchableOpacity style={styles.headerBtn} onPress={() => setGroupModal(true)}>
          <Ionicons name="people-outline" size={20} color={ZuvoTheme.primary} />
        </TouchableOpacity>
      </View>

      <NotesStrip />

      <Modal visible={groupModal} transparent animationType="fade" onRequestClose={() => setGroupModal(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: ZuvoTheme.surface, borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: ZuvoTheme.borderStrong }}>
            <Text style={{ color: ZuvoTheme.primary, fontSize: 16, fontWeight: '700' }}>New Group Chat</Text>
            <TextInput
              style={styles.composerInput}
              placeholder="Group name"
              placeholderTextColor={ZuvoTheme.muted}
              value={groupName}
              onChangeText={setGroupName}
            />
            {selectedMembers.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {selectedMembers.map((m) => {
                  const mid = m.id || m._id || '';
                  return (
                    <TouchableOpacity
                      key={mid}
                      onPress={() => setSelectedMembers(prev => prev.filter(p => (p.id || p._id) !== mid))}
                      style={{ backgroundColor: ZuvoTheme.surfaceElevated, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}
                    >
                      <Text style={{ color: ZuvoTheme.primary, fontSize: 12 }}>@{m.username || m.name} ✕</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            <TextInput
              style={styles.composerInput}
              placeholder="Search users by name or @username..."
              placeholderTextColor={ZuvoTheme.muted}
              value={memberSearch}
              onChangeText={setMemberSearch}
              autoCapitalize="none"
            />
            {memberResults.length > 0 && (
              <View style={{ maxHeight: 150, backgroundColor: ZuvoTheme.background, borderRadius: 10, padding: 6, gap: 4 }}>
                {memberResults.map((u) => {
                  const uid = u.id || u._id || '';
                  const alreadyAdded = selectedMembers.some(m => (m.id || m._id) === uid);
                  return (
                    <TouchableOpacity
                      key={uid}
                      onPress={() => {
                        if (!alreadyAdded) setSelectedMembers(prev => [...prev, u]);
                      }}
                      style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, paddingHorizontal: 8 }}
                    >
                      <Text style={{ color: ZuvoTheme.primary, fontSize: 13 }}>{u.name || u.username} @{u.username}</Text>
                      <Text style={{ color: ZuvoTheme.success, fontSize: 12 }}>{alreadyAdded ? 'Added' : '+ Add'}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity onPress={() => setGroupModal(false)} style={{ padding: 10 }}>
                <Text style={{ color: ZuvoTheme.secondary }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  const ids = selectedMembers.map(m => m.id || m._id).filter(Boolean) as string[];
                  if (!groupName.trim() || ids.length < 2) {
                    Alert.alert('Invalid Group', 'Enter a group name and select at least 2 participants.');
                    return;
                  }
                  try {
                    const res = await api.post('/api/v1/chat/groups', { name: groupName.trim(), participants: ids });
                    await fetchConversations(true);
                    if (res.data?.data?._id) {
                      openConversation(res.data.data);
                    }
                    setGroupModal(false);
                    setGroupName('');
                    setMemberSearch('');
                    setMemberResults([]);
                    setSelectedMembers([]);
                  } catch {
                    showToast('Could not create group.', 'error');
                  }
                }}
                style={{ backgroundColor: ZuvoTheme.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }}
              >
                <Text style={{ color: ZuvoTheme.primaryForeground, fontWeight: '600' }}>Create ({selectedMembers.length})</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {loading ? (
        <View style={styles.list}>
          <SkeletonLoader count={4} />
        </View>
      ) : error && conversations.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="chatbubbles-outline" size={44} color={ZuvoTheme.muted} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => fetchConversations()}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={item => item._id}
          renderItem={renderConversation}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => fetchConversations(true)} tintColor={ZuvoTheme.primary} colors={[ZuvoTheme.primary]} />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="chatbubble-ellipses-outline" size={48} color={ZuvoTheme.muted} />
              <Text style={styles.emptyTitle}>No conversations yet</Text>
              <Text style={styles.emptySub}>Start a chat from a profile to see it here.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ZuvoTheme.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: ZuvoTheme.border,
    gap: 12,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    color: ZuvoTheme.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: ZuvoTheme.muted,
    fontSize: 11,
    marginTop: 2,
  },
  list: {
    padding: 16,
    flexGrow: 1,
  },
  convItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  convAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: ZuvoTheme.surfaceElevated,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  convAvatarImage: {
    width: 44,
    height: 44,
  },
  convAvatarText: {
    color: ZuvoTheme.accent,
    fontWeight: 'bold',
    fontSize: 17,
  },
  convBody: {
    flex: 1,
  },
  convTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  convName: {
    color: ZuvoTheme.primary,
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  convTime: {
    color: ZuvoTheme.muted,
    fontSize: 11,
  },
  convPreview: {
    color: ZuvoTheme.secondary,
    fontSize: 13,
    marginTop: 3,
  },
  messageList: {
    padding: 16,
    flexGrow: 1,
  },
  bubbleRow: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  bubbleRowMine: {
    justifyContent: 'flex-end',
  },
  bubbleRowTheirs: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 16,
    paddingVertical: 9,
    paddingHorizontal: 13,
  },
  bubbleMine: {
    backgroundColor: ZuvoTheme.primary,
    borderBottomRightRadius: 4,
  },
  bubblePending: {
    opacity: 0.65,
  },
  bubbleTheirs: {
    backgroundColor: ZuvoTheme.surface,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  bubbleSender: {
    color: ZuvoTheme.accent,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 3,
  },
  bubbleText: {
    color: ZuvoTheme.accent,
    fontSize: 15,
    lineHeight: 21,
  },
  bubbleTextMine: {
    color: ZuvoTheme.primaryForeground,
  },
  bubbleTime: {
    color: ZuvoTheme.muted,
    fontSize: 10,
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  bubbleTimeMine: {
    color: ZuvoTheme.surfaceElevated,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    padding: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 12,
    borderTopWidth: 1,
    borderTopColor: ZuvoTheme.border,
    backgroundColor: ZuvoTheme.background,
  },
  chatError: {
    color: ZuvoTheme.danger,
    fontSize: 12,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  composerInput: {
    flex: 1,
    maxHeight: 110,
    minHeight: 44,
    color: ZuvoTheme.primary,
    fontSize: 15,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: ZuvoTheme.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: ZuvoTheme.surfaceElevated,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 32,
  },
  errorText: {
    color: ZuvoTheme.secondary,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
  },
  retryBtn: {
    marginTop: 12,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: ZuvoTheme.primary,
  },
  retryBtnText: {
    color: ZuvoTheme.primaryForeground,
    fontWeight: '600',
    fontSize: 14,
  },
  emptyTitle: {
    color: ZuvoTheme.primary,
    fontSize: 17,
    fontWeight: '600',
    marginTop: 8,
  },
  emptySub: {
    color: ZuvoTheme.muted,
    fontSize: 13,
    textAlign: 'center',
  },
});
