import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Href, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../utils/api';
import { ZuvoTheme } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';

export default function LiveStreamsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();

  const [streams, setStreams] = useState<any[]>([]);
  const [tab, setTab] = useState<'live' | 'ended'>('live');
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('coding');

  const loadStreams = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/api/v1/streams?status=${tab}`);
      setStreams(res.data?.data || []);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    loadStreams();
  }, [loadStreams]);

  const handleGoLive = async () => {
    if (!title.trim()) return;
    try {
      const res = await api.post('/api/v1/streams', { title: title.trim(), category });
      const streamId = res.data?.data?.stream?._id;
      if (streamId) {
        setCreateOpen(false);
        setTitle('');
        router.push(`/live/${streamId}` as Href);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not start stream.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <View style={[styles.topBar, { borderColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.primary} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: theme.primary }]}>Live Streams</Text>
        <TouchableOpacity onPress={() => setCreateOpen(true)}>
          <Ionicons name="videocam-outline" size={24} color="#F43F5E" />
        </TouchableOpacity>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingTop: 12 }}>
        <TouchableOpacity style={[styles.tabPill, tab === 'live' && styles.tabActive]} onPress={() => setTab('live')}>
          <Text style={[styles.tabText, tab === 'live' && { color: '#000' }]}>Live Now</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabPill, tab === 'ended' && styles.tabActive]} onPress={() => setTab('ended')}>
          <Text style={[styles.tabText, tab === 'ended' && { color: '#000' }]}>VOD Replays</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {loading ? (
          <ActivityIndicator color={ZuvoTheme.primary} style={{ marginTop: 24 }} />
        ) : streams.length === 0 ? (
          <Text style={styles.empty}>No {tab === 'live' ? 'live streams' : 'VOD replays'} yet.</Text>
        ) : (
          streams.map((st) => (
            <TouchableOpacity key={st._id} style={styles.card} onPress={() => router.push(`/live/${st._id}` as Href)}>
              <Text style={styles.liveTag}>{st.status === 'live' ? 'LIVE' : 'VOD'} · {st.viewerCount || 0} viewers</Text>
              <Text style={styles.title}>{st.title}</Text>
              <Text style={styles.sub}>@{st.host?.username || 'creator'} · {st.category}</Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal visible={createOpen} animationType="slide" transparent onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.title}>Start Live Stream</Text>
            <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="Stream Title *" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={category} onChangeText={setCategory} placeholder="Category" placeholderTextColor={ZuvoTheme.muted} />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity style={styles.tabPill} onPress={() => setCreateOpen(false)}>
                <Text style={styles.tabText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.tabPill, { backgroundColor: '#F43F5E' }]} onPress={handleGoLive}>
                <Text style={[styles.tabText, { color: '#FFF' }]}>Go Live</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { fontSize: 17, fontWeight: '700' },
  tabPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 99, backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border },
  tabActive: { backgroundColor: ZuvoTheme.primary },
  tabText: { color: ZuvoTheme.secondary, fontSize: 12, fontWeight: '700' },
  content: { padding: 18, gap: 10 },
  card: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: 'rgba(244,63,94,0.35)', borderRadius: 16, padding: 16, gap: 6 },
  liveTag: { color: '#FB7185', fontSize: 11, fontWeight: '700' },
  title: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: '800' },
  sub: { color: ZuvoTheme.secondary, fontSize: 12 },
  empty: { color: ZuvoTheme.muted, fontSize: 13, textAlign: 'center', marginTop: 24 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: ZuvoTheme.surface, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: ZuvoTheme.border, gap: 10 },
  input: { backgroundColor: ZuvoTheme.surfaceElevated, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: ZuvoTheme.primary, fontSize: 13 },
});
