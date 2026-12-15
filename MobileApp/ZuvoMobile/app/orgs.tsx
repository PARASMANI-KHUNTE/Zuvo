import React, { useEffect, useState } from 'react';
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
import api, { setActiveOrgContext, subscribeOrgContext, getActiveOrgContext } from '../utils/api';
import { ActingOrgBanner } from '../components/ActingOrgBanner';
import { ZuvoTheme } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';

export default function OrgsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();

  const [orgs, setOrgs] = useState<any[]>([]);
  const [myOrgs, setMyOrgs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingOrgId, setActingOrgId] = useState<string | null>(() => getActiveOrgContext().orgId);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [industry, setIndustry] = useState('');
  const [creating, setCreating] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [allRes, mineRes] = await Promise.allSettled([
        api.get('/api/v1/orgs'),
        api.get('/api/v1/orgs/mine'),
      ]);
      if (allRes.status === 'fulfilled') setOrgs(allRes.value.data?.data || []);
      if (mineRes.status === 'fulfilled') setMyOrgs(mineRes.value.data?.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const unsub = subscribeOrgContext(() => setActingOrgId(getActiveOrgContext().orgId));
    loadData();
    return unsub;
  }, []);

  const handleCreate = async () => {
    if (!name.trim()) return;
    setCreating(true);
    try {
      const res = await api.post('/api/v1/orgs', { name: name.trim(), tagline: tagline.trim(), industry: industry.trim() });
      if (res.data?.success) {
        setCreateOpen(false);
        setName('');
        setTagline('');
        setIndustry('');
        router.push(`/org/${res.data.data.slug}` as Href);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to create organization.');
    } finally {
      setCreating(false);
    }
  };

  const toggleActAs = (org: any) => {
    const nextId = actingOrgId === org._id ? null : org._id;
    setActiveOrgContext(
      nextId,
      nextId ? org.name : null,
      nextId ? { slug: org.slug, role: org.viewerRole, logo: org.logo } : undefined
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <View style={[styles.topBar, { borderColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.primary} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: theme.primary }]}>Organizations</Text>
        <TouchableOpacity onPress={() => setCreateOpen(true)}>
          <Ionicons name="add-circle-outline" size={24} color={theme.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <ActingOrgBanner />
        {myOrgs.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>YOUR ORGANIZATIONS</Text>
            {myOrgs.map((org) => {
              const acting = actingOrgId === org._id;
              return (
                <TouchableOpacity
                  key={org._id}
                  style={styles.card}
                  onPress={() => router.push(`/org/${org.slug}` as Href)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{org.name}</Text>
                    <Text style={styles.cardSub}>{org.viewerRole} · {org.tagline || 'Organization'}</Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.pillBtn, acting && styles.pillBtnActive]}
                    onPress={() => toggleActAs(org)}
                  >
                    <Text style={[styles.pillBtnText, acting && { color: '#000' }]}>
                      {acting ? 'Acting' : 'Act As'}
                    </Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>BROWSE</Text>
        {loading ? (
          <ActivityIndicator color={ZuvoTheme.primary} style={{ marginTop: 24 }} />
        ) : orgs.length === 0 ? (
          <Text style={styles.empty}>No organizations yet. Tap + to create one.</Text>
        ) : (
          orgs.map((org) => (
            <TouchableOpacity
              key={org._id}
              style={styles.card}
              onPress={() => router.push(`/org/${org.slug}` as Href)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{org.name}</Text>
                <Text style={styles.cardSub}>{org.tagline || org.industry || 'Organization Page'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={ZuvoTheme.muted} />
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal visible={createOpen} animationType="slide" transparent onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create Organization</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Organization Name *" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={tagline} onChangeText={setTagline} placeholder="Tagline" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={industry} onChangeText={setIndustry} placeholder="Industry" placeholderTextColor={ZuvoTheme.muted} />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity style={styles.pillBtn} onPress={() => setCreateOpen(false)}>
                <Text style={styles.pillBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.pillBtn, styles.pillBtnActive]} onPress={handleCreate} disabled={creating}>
                <Text style={[styles.pillBtnText, { color: '#000' }]}>{creating ? 'Saving...' : 'Create'}</Text>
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
  section: { marginBottom: 14, gap: 10 },
  sectionTitle: { fontSize: 11, fontWeight: '700', color: ZuvoTheme.secondary, letterSpacing: 0.8 },
  card: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 14, padding: 14, gap: 10 },
  cardTitle: { color: ZuvoTheme.primary, fontSize: 15, fontWeight: '700' },
  cardSub: { color: ZuvoTheme.secondary, fontSize: 12, marginTop: 2 },
  pillBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: ZuvoTheme.surfaceElevated, borderWidth: 1, borderColor: ZuvoTheme.borderStrong },
  pillBtnActive: { backgroundColor: '#10B981', borderColor: '#10B981' },
  pillBtnText: { color: ZuvoTheme.primary, fontSize: 12, fontWeight: '700' },
  empty: { color: ZuvoTheme.muted, fontSize: 13, textAlign: 'center', marginTop: 24 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: ZuvoTheme.surface, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: ZuvoTheme.border, gap: 10 },
  modalTitle: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  input: { backgroundColor: ZuvoTheme.surfaceElevated, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: ZuvoTheme.primary, fontSize: 14 },
});
