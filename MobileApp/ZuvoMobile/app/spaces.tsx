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

export default function SpacesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();

  const [spaces, setSpaces] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('tech');

  const loadSpaces = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/v1/spaces');
      setSpaces(res.data?.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSpaces();
  }, [loadSpaces]);

  const handleStart = async () => {
    if (!title.trim()) return;
    try {
      const res = await api.post('/api/v1/spaces', { title: title.trim(), category });
      const spaceId = res.data?.data?.space?._id;
      if (spaceId) {
        setCreateOpen(false);
        setTitle('');
        router.push(`/space/${spaceId}` as Href);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to start Audio Space.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <View style={[styles.topBar, { borderColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.primary} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: theme.primary }]}>Audio Spaces</Text>
        <TouchableOpacity onPress={() => setCreateOpen(true)}>
          <Ionicons name="add-circle-outline" size={24} color={theme.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {loading ? (
          <ActivityIndicator color={ZuvoTheme.primary} style={{ marginTop: 24 }} />
        ) : spaces.length === 0 ? (
          <Text style={styles.empty}>No live Audio Spaces right now. Tap + to host one.</Text>
        ) : (
          spaces.map((sp) => (
            <TouchableOpacity
              key={sp._id}
              style={styles.card}
              onPress={() => router.push(`/space/${sp._id}` as Href)}
            >
              <Text style={styles.liveTag}>LIVE · {sp.category} · {sp.viewerCount || 1} listening</Text>
              <Text style={styles.title}>{sp.title}</Text>
              <Text style={styles.sub}>Hosted by {sp.host?.name || 'Host'}</Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal visible={createOpen} animationType="slide" transparent onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.title}>Start Audio Space</Text>
            <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="Topic *" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={category} onChangeText={setCategory} placeholder="Category" placeholderTextColor={ZuvoTheme.muted} />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity style={styles.pillBtn} onPress={() => setCreateOpen(false)}>
                <Text style={styles.pillText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.pillBtn, { backgroundColor: '#8B5CF6' }]} onPress={handleStart}>
                <Text style={[styles.pillText, { color: '#FFF' }]}>Go Live</Text>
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
  content: { padding: 18, gap: 10 },
  card: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: 'rgba(139,92,246,0.35)', borderRadius: 16, padding: 16, gap: 6 },
  liveTag: { color: '#C4B5FD', fontSize: 11, fontWeight: '700' },
  title: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: '800' },
  sub: { color: ZuvoTheme.secondary, fontSize: 12 },
  empty: { color: ZuvoTheme.muted, fontSize: 13, textAlign: 'center', marginTop: 24 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: ZuvoTheme.surface, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: ZuvoTheme.border, gap: 10 },
  input: { backgroundColor: ZuvoTheme.surfaceElevated, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: ZuvoTheme.primary, fontSize: 13 },
  pillBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: ZuvoTheme.surfaceElevated },
  pillText: { color: ZuvoTheme.primary, fontSize: 12, fontWeight: '700' },
});
