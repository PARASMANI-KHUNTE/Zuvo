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
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../utils/api';
import { ZuvoTheme } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';

export default function JobsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();

  const [jobs, setJobs] = useState<any[]>([]);
  const [apps, setApps] = useState<any[]>([]);
  const [tab, setTab] = useState<'browse' | 'applied'>('browse');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  const [coverNote, setCoverNote] = useState('');

  const loadJobs = useCallback(async (query = q) => {
    setLoading(true);
    try {
      const [jRes, aRes] = await Promise.allSettled([
        api.get(`/api/v1/jobs${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`),
        api.get('/api/v1/jobs/applications/mine'),
      ]);
      if (jRes.status === 'fulfilled') setJobs(jRes.value.data?.data || []);
      if (aRes.status === 'fulfilled') setApps(aRes.value.data?.data || []);
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleApply = async () => {
    if (!selectedJob) return;
    try {
      await api.post(`/api/v1/jobs/${selectedJob._id}/apply`, { coverNote });
      Alert.alert('Applied', 'Your Career Profile & CV were submitted.');
      setSelectedJob(null);
      setCoverNote('');
      loadJobs();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not submit application.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <View style={[styles.topBar, { borderColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.primary} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: theme.primary }]}>Jobs</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingTop: 12 }}>
        <TouchableOpacity style={[styles.tabPill, tab === 'browse' && styles.tabPillActive]} onPress={() => setTab('browse')}>
          <Text style={[styles.tabText, tab === 'browse' && { color: '#000' }]}>Browse ({jobs.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabPill, tab === 'applied' && styles.tabPillActive]} onPress={() => setTab('applied')}>
          <Text style={[styles.tabText, tab === 'applied' && { color: '#000' }]}>Applied ({apps.length})</Text>
        </TouchableOpacity>
      </View>

      {tab === 'browse' ? (
        <TextInput
          style={styles.searchInput}
          value={q}
          onChangeText={(txt) => {
            setQ(txt);
            loadJobs(txt);
          }}
          placeholder="Search jobs or skills..."
          placeholderTextColor={ZuvoTheme.muted}
        />
      ) : null}

      <ScrollView contentContainerStyle={styles.content}>
        {loading ? (
          <ActivityIndicator color={ZuvoTheme.primary} style={{ marginTop: 24 }} />
        ) : tab === 'browse' ? (
          jobs.length === 0 ? (
            <Text style={styles.empty}>No open jobs yet.</Text>
          ) : (
            jobs.map((job) => (
              <View key={job._id} style={styles.card}>
                <Text style={styles.orgLabel}>{job.organization?.name || 'Organization'} · {job.workplaceType}</Text>
                <Text style={styles.cardTitle}>{job.title}</Text>
                <Text style={styles.cardSub} numberOfLines={2}>{job.description}</Text>
                {job.hasApplied ? (
                  <Text style={styles.appliedBadge}>Applied</Text>
                ) : (
                  <TouchableOpacity style={styles.applyBtn} onPress={() => setSelectedJob(job)}>
                    <Text style={styles.applyBtnText}>Easy Apply</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))
          )
        ) : apps.length === 0 ? (
          <Text style={styles.empty}>No applications submitted yet.</Text>
        ) : (
          apps.map((app) => (
            <View key={app._id} style={styles.card}>
              <Text style={styles.cardTitle}>{app.job?.title || 'Role'}</Text>
              <Text style={styles.cardSub}>Status: {app.status}</Text>
            </View>
          ))
        )}
      </ScrollView>

      <Modal visible={Boolean(selectedJob)} animationType="slide" transparent onRequestClose={() => setSelectedJob(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>Easy Apply · {selectedJob?.title}</Text>
            <Text style={styles.cardSub}>Your Career Profile &amp; CV will be attached automatically.</Text>
            <TextInput
              style={[styles.searchInput, { marginHorizontal: 0, height: 80, textAlignVertical: 'top' }]}
              multiline
              value={coverNote}
              onChangeText={setCoverNote}
              placeholder="Optional cover note..."
              placeholderTextColor={ZuvoTheme.muted}
            />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity style={styles.tabPill} onPress={() => setSelectedJob(null)}>
                <Text style={styles.tabText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.tabPill, styles.tabPillActive]} onPress={handleApply}>
                <Text style={[styles.tabText, { color: '#000' }]}>Submit</Text>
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
  tabPillActive: { backgroundColor: ZuvoTheme.primary },
  tabText: { color: ZuvoTheme.secondary, fontSize: 12, fontWeight: '700' },
  searchInput: { marginHorizontal: 18, marginTop: 12, backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: ZuvoTheme.primary, fontSize: 13 },
  content: { padding: 18, gap: 10 },
  card: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 14, padding: 14, gap: 6 },
  orgLabel: { color: '#38BDF8', fontSize: 11, fontWeight: '700' },
  cardTitle: { color: ZuvoTheme.primary, fontSize: 15, fontWeight: '700' },
  cardSub: { color: ZuvoTheme.secondary, fontSize: 12 },
  applyBtn: { marginTop: 6, alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: ZuvoTheme.primary },
  applyBtnText: { color: ZuvoTheme.primaryForeground, fontSize: 12, fontWeight: '700' },
  appliedBadge: { color: '#34D399', fontSize: 12, fontWeight: '700', marginTop: 4 },
  empty: { color: ZuvoTheme.muted, fontSize: 13, textAlign: 'center', marginTop: 24 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: ZuvoTheme.surface, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: ZuvoTheme.border, gap: 10 },
});
