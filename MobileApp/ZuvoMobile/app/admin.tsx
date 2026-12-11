import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { ZuvoTheme } from '@/constants/theme';

type Tab = 'overview' | 'moderation' | 'reports';

export default function AdminScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState<any>(null);
  const [modQueue, setModQueue] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [anaRes, modRes, repRes] = await Promise.all([
        api.get('/admin/analytics'),
        api.get('/api/v1/blogs/moderation/queue?limit=30'),
        api.get('/api/v1/interactions/admin/reports?limit=30'),
      ]);
      setAnalytics(anaRes.data?.data || null);
      setModQueue(modRes.data?.data || []);
      setReports(repRes.data?.data || []);
    } catch (err: any) {
      Alert.alert('Admin Error', err.response?.data?.message || 'Failed to load admin console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      loadData();
    } else {
      setLoading(false);
    }
  }, [user, loadData]);

  const handleModeratePost = async (id: string, decision: 'approved' | 'flagged_hidden') => {
    try {
      await api.patch(`/api/v1/blogs/moderation/${id}`, { decision });
      setModQueue((prev) => prev.filter((p) => p._id !== id));
    } catch {
      Alert.alert('Error', 'Could not update moderation decision.');
    }
  };

  const handleReviewReport = async (id: string, status: 'reviewed' | 'dismissed' | 'action_taken') => {
    try {
      await api.patch(`/api/v1/interactions/admin/reports/${id}`, { status });
      setReports((prev) => prev.map((r) => (r._id === id ? { ...r, status } : r)));
    } catch {
      Alert.alert('Error', 'Could not update report.');
    }
  };

  if (user?.role !== 'admin') {
    return (
      <View style={styles.center}>
        <Ionicons name="shield-outline" size={44} color={ZuvoTheme.muted} />
        <Text style={styles.emptyTitle}>Admin Access Required</Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={ZuvoTheme.primary} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Admin Console</Text>
        <TouchableOpacity onPress={loadData}>
          <Ionicons name="refresh" size={20} color={ZuvoTheme.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.tabRow}>
        {(['overview', 'moderation', 'reports'] as Tab[]).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.tabPill, tab === t && styles.tabPillActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={ZuvoTheme.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {tab === 'overview' && (
            <View style={styles.grid}>
              <StatBox label="Users" value={analytics?.users?.total ?? '-'} />
              <StatBox label="Suspended" value={analytics?.users?.suspended ?? '-'} />
              <StatBox label="Posts" value={analytics?.posts?.total ?? '-'} />
              <StatBox label="Flagged" value={analytics?.posts?.flagged ?? '-'} />
              <StatBox label="Pending Reports" value={analytics?.reports?.pending ?? '-'} />
            </View>
          )}

          {tab === 'moderation' && (
            <View style={{ gap: 12 }}>
              {modQueue.length === 0 && <Text style={styles.mutedText}>No flagged posts in queue.</Text>}
              {modQueue.map((post) => (
                <View key={post._id} style={styles.card}>
                  <Text style={styles.cardTitle}>{post.title || post.slug}</Text>
                  <Text style={styles.mutedText}>
                    {post.moderationStatus} · score {Number(post.moderationScore || 0).toFixed(2)}
                  </Text>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.approveBtn]}
                      onPress={() => handleModeratePost(post._id, 'approved')}
                    >
                      <Text style={styles.actionText}>Approve</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.rejectBtn]}
                      onPress={() => handleModeratePost(post._id, 'flagged_hidden')}
                    >
                      <Text style={styles.actionText}>Hide</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          {tab === 'reports' && (
            <View style={{ gap: 12 }}>
              {reports.length === 0 && <Text style={styles.mutedText}>No reports found.</Text>}
              {reports.map((r) => (
                <View key={r._id} style={styles.card}>
                  <Text style={styles.cardTitle}>
                    {r.targetType?.toUpperCase()} · {r.reason}
                  </Text>
                  <Text style={styles.mutedText}>Status: {r.status}</Text>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.rejectBtn]}
                      onPress={() => handleReviewReport(r._id, 'action_taken')}
                    >
                      <Text style={styles.actionText}>Action</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.approveBtn]}
                      onPress={() => handleReviewReport(r._id, 'reviewed')}
                    >
                      <Text style={styles.actionText}>Reviewed</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.neutralBtn]}
                      onPress={() => handleReviewReport(r._id, 'dismissed')}
                    >
                      <Text style={styles.actionText}>Dismiss</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function StatBox({ label, value }: { label: string; value: number | string }) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.mutedText}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ZuvoTheme.background, paddingTop: 52 },
  center: { flex: 1, backgroundColor: ZuvoTheme.background, justifyContent: 'center', alignItems: 'center', gap: 12 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  topTitle: { color: ZuvoTheme.primary, fontSize: 18, fontWeight: 'bold' },
  tabRow: { flexDirection: 'row', gap: 8, padding: 14 },
  tabPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: ZuvoTheme.surface },
  tabPillActive: { backgroundColor: ZuvoTheme.primary },
  tabText: { color: ZuvoTheme.muted, fontSize: 11, fontWeight: '700' },
  tabTextActive: { color: ZuvoTheme.primaryForeground },
  content: { padding: 16, paddingBottom: 40 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statBox: {
    width: '48%',
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  statValue: { color: ZuvoTheme.primary, fontSize: 22, fontWeight: '700', marginTop: 4 },
  card: {
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    gap: 6,
  },
  cardTitle: { color: ZuvoTheme.primary, fontSize: 14, fontWeight: '600' },
  mutedText: { color: ZuvoTheme.muted, fontSize: 12 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  approveBtn: { backgroundColor: '#065f46' },
  rejectBtn: { backgroundColor: '#7f1d1d' },
  neutralBtn: { backgroundColor: ZuvoTheme.surfaceElevated },
  actionText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  emptyTitle: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: '600' },
  backBtn: { backgroundColor: ZuvoTheme.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
  backBtnText: { color: ZuvoTheme.primaryForeground, fontWeight: '600' },
});
