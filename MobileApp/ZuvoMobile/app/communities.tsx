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

export default function CommunitiesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();

  const [communities, setCommunities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('tech');

  const loadCommunities = useCallback(async (query = q) => {
    setLoading(true);
    try {
      const res = await api.get(`/api/v1/communities${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`);
      setCommunities(res.data?.data || []);
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    loadCommunities();
  }, [loadCommunities]);

  const handleCreate = async () => {
    if (!name.trim()) return;
    try {
      const res = await api.post('/api/v1/communities', {
        name: name.trim(),
        description: description.trim(),
        category: category.trim() || 'general',
        flairs: ['Discussion', 'Question', 'Showcase'],
        rules: [{ order: 1, title: 'Be respectful', description: 'Follow community standards.' }],
      });
      if (res.data?.success) {
        setCreateOpen(false);
        setName('');
        setDescription('');
        router.push(`/community/${res.data.data.slug}` as Href);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to create community.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <View style={[styles.topBar, { borderColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.primary} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: theme.primary }]}>Communities</Text>
        <TouchableOpacity onPress={() => setCreateOpen(true)}>
          <Ionicons name="add-circle-outline" size={24} color={theme.primary} />
        </TouchableOpacity>
      </View>

      <TextInput
        style={styles.searchInput}
        value={q}
        onChangeText={(txt) => {
          setQ(txt);
          loadCommunities(txt);
        }}
        placeholder="Search communities..."
        placeholderTextColor={ZuvoTheme.muted}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {loading ? (
          <ActivityIndicator color={ZuvoTheme.primary} style={{ marginTop: 24 }} />
        ) : communities.length === 0 ? (
          <Text style={styles.empty}>No communities yet. Tap + to create one.</Text>
        ) : (
          communities.map((c) => (
            <TouchableOpacity
              key={c._id}
              style={styles.card}
              onPress={() => router.push(`/community/${c.slug}` as Href)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.slugLabel}>c/{c.slug} · {c.membersCount || 1} members</Text>
                <Text style={styles.cardTitle}>{c.name}</Text>
                {c.description ? <Text style={styles.cardSub} numberOfLines={2}>{c.description}</Text> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={ZuvoTheme.muted} />
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal visible={createOpen} animationType="slide" transparent onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>Start Community</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Community Name *" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={category} onChangeText={setCategory} placeholder="Category (e.g. tech)" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={description} onChangeText={setDescription} placeholder="Description" placeholderTextColor={ZuvoTheme.muted} />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity style={styles.pillBtn} onPress={() => setCreateOpen(false)}>
                <Text style={styles.pillBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.pillBtn, { backgroundColor: ZuvoTheme.primary }]} onPress={handleCreate}>
                <Text style={[styles.pillBtnText, { color: ZuvoTheme.primaryForeground }]}>Create</Text>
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
  searchInput: { marginHorizontal: 18, marginTop: 12, backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: ZuvoTheme.primary, fontSize: 13 },
  content: { padding: 18, gap: 10 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 14, padding: 14, gap: 10 },
  slugLabel: { color: '#C084FC', fontSize: 11, fontWeight: '700' },
  cardTitle: { color: ZuvoTheme.primary, fontSize: 15, fontWeight: '700' },
  cardSub: { color: ZuvoTheme.secondary, fontSize: 12, marginTop: 2 },
  empty: { color: ZuvoTheme.muted, fontSize: 13, textAlign: 'center', marginTop: 24 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: ZuvoTheme.surface, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: ZuvoTheme.border, gap: 10 },
  input: { backgroundColor: ZuvoTheme.surfaceElevated, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, color: ZuvoTheme.primary, fontSize: 13 },
  pillBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: ZuvoTheme.surfaceElevated },
  pillBtnText: { color: ZuvoTheme.primary, fontSize: 12, fontWeight: '700' },
});
