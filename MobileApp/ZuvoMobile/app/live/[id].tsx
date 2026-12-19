import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../utils/api';
import { DEV_BUILD_NOTICE, isNativeWebRtcAvailable } from '../../utils/livekitCapability';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { ZuvoTheme } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';

export default function LiveStreamRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();
  const { user } = useAuth();
  const { socket } = useSocket();

  const [stream, setStream] = useState<any>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [hearts, setHearts] = useState(0);
  const [loading, setLoading] = useState(true);

  const viewerId = String(user?.id || (user as any)?._id || '');
  const hasNativeRtc = isNativeWebRtcAvailable();

  const loadStream = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await api.get(`/api/v1/streams/${id}`);
      const st = res.data?.data?.stream;
      setStream(st);
      setHearts(st?.heartsCount || 0);
    } catch {
      setStream(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadStream();
  }, [loadStream]);

  useEffect(() => {
    if (!socket || !id) return;
    socket.emit('stream:join', id);
    const onComment = (c: any) => setComments((prev) => [...prev.slice(-80), c]);
    const onHeart = (d: any) => { if (typeof d?.heartsCount === 'number') setHearts(d.heartsCount); };
    const onViewers = (d: any) => {
      if (typeof d?.viewerCount === 'number') {
        setStream((prev: any) => (prev ? { ...prev, viewerCount: d.viewerCount } : prev));
      }
    };
    const onEnded = () => {
      Alert.alert('Stream Ended', 'The host ended this broadcast.');
      loadStream();
    };
    socket.on('stream:comment', onComment);
    socket.on('stream:heart', onHeart);
    socket.on('stream:viewers', onViewers);
    socket.on('stream:ended', onEnded);
    return () => {
      socket.emit('stream:leave', id);
      socket.off('stream:comment', onComment);
      socket.off('stream:heart', onHeart);
      socket.off('stream:viewers', onViewers);
      socket.off('stream:ended', onEnded);
    };
  }, [socket, id, loadStream]);

  const isHost = Boolean(viewerId && stream?.hostId?.toString() === viewerId);

  const handleSendComment = () => {
    if (!socket || !input.trim()) return;
    socket.emit('stream:comment', { streamId: id, text: input.trim() });
    setInput('');
  };

  const handleEnd = async () => {
    await api.post(`/api/v1/streams/${id}/end`, {}).catch(() => null);
    Alert.alert('Stream Ended', 'Your live broadcast has ended.');
    router.back();
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={ZuvoTheme.primary} />
      </View>
    );
  }

  if (!stream) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Text style={{ color: ZuvoTheme.secondary }}>Stream not found.</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <View style={[styles.topBar, { borderColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.primary} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: theme.primary }]} numberOfLines={1}>{stream.title}</Text>
        <TouchableOpacity onPress={() => socket?.emit('stream:heart', { streamId: id })}>
          <Text style={{ color: '#FB7185', fontWeight: '700' }}>♥ {hearts}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.videoBox}>
          <Text style={styles.liveTag}>{stream.status === 'live' ? 'LIVE STREAM' : 'VOD REPLAY'}</Text>
          <Text style={styles.sub}>@{stream.host?.username || 'creator'} · {stream.viewerCount || 1} viewers</Text>
          {!hasNativeRtc ? <Text style={styles.noticeText}>{DEV_BUILD_NOTICE}</Text> : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {!isHost && stream.status === 'live' ? (
            <TouchableOpacity
              style={[styles.btn, { flex: 1, backgroundColor: ZuvoTheme.surface }]}
              onPress={async () => {
                try {
                  await api.post(`/api/v1/streams/${id}/cohost/request`);
                  Alert.alert('Requested', 'Co-host request sent.');
                } catch (err: any) {
                  Alert.alert('Error', err?.response?.data?.message || 'Could not send co-host request.');
                }
              }}
            >
              <Text style={styles.btnText}>Request Co-Host</Text>
            </TouchableOpacity>
          ) : null}
          {isHost && stream.status === 'live' ? (
            <TouchableOpacity style={[styles.btn, { flex: 1, backgroundColor: '#EF4444' }]} onPress={handleEnd}>
              <Text style={[styles.btnText, { color: '#FFF' }]}>End Broadcast</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.chatBox}>
          <Text style={styles.sectionTitle}>LIVE CHAT</Text>
          {comments.length === 0 ? (
            <Text style={styles.sub}>Be the first to comment.</Text>
          ) : (
            comments.map((c) => (
              <Text key={c.id} style={styles.chatMsg}>
                <Text style={{ fontWeight: '700', color: ZuvoTheme.primary }}>@{c.username}: </Text>
                {c.text}
              </Text>
            ))
          )}
        </View>
      </ScrollView>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Say something live..."
          placeholderTextColor={ZuvoTheme.muted}
        />
        <TouchableOpacity style={styles.sendBtn} onPress={handleSendComment}>
          <Ionicons name="send" size={18} color="#000" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { fontSize: 16, fontWeight: '700', flex: 1, marginHorizontal: 12 },
  content: { padding: 18, gap: 12 },
  videoBox: { backgroundColor: '#09090B', borderWidth: 1, borderColor: 'rgba(244,63,94,0.35)', borderRadius: 16, padding: 18, gap: 8, minHeight: 160, justifyContent: 'center' },
  liveTag: { color: '#FB7185', fontSize: 11, fontWeight: '800' },
  sub: { color: ZuvoTheme.secondary, fontSize: 12 },
  noticeText: { color: '#FDE68A', fontSize: 11, marginTop: 4 },
  btn: { paddingVertical: 11, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: ZuvoTheme.border },
  btnText: { color: ZuvoTheme.primary, fontSize: 12, fontWeight: '700' },
  chatBox: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 14, padding: 14, gap: 6 },
  sectionTitle: { color: ZuvoTheme.muted, fontSize: 11, fontWeight: '700' },
  chatMsg: { color: ZuvoTheme.secondary, fontSize: 13 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderTopWidth: 1, borderColor: ZuvoTheme.border },
  input: { flex: 1, backgroundColor: ZuvoTheme.surfaceElevated, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, color: ZuvoTheme.primary, fontSize: 13 },
  sendBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: ZuvoTheme.primary, justifyContent: 'center', alignItems: 'center' },
});
