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
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { ZuvoTheme } from '@/constants/theme';

type Tab = 'overview' | 'moderation' | 'reports' | 'users' | 'analytics' | 'feed' | 'dlq' | 'audit';

const ADMIN_TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'moderation', label: 'Moderation' },
  { id: 'reports', label: 'Reports' },
  { id: 'users', label: 'Users' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'feed', label: 'Feed' },
  { id: 'dlq', label: 'DLQ' },
  { id: 'audit', label: 'Audit' },
];

export default function AdminScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [analytics, setAnalytics] = useState<any>(null);
  const [modQueue, setModQueue] = useState<any[]>([]);
  const [modPage, setModPage] = useState(1);
  const [modPages, setModPages] = useState(1);

  const [reports, setReports] = useState<any[]>([]);
  const [repPage, setRepPage] = useState(1);
  const [repPages, setRepPages] = useState(1);

  const [users, setUsers] = useState<any[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [userPages, setUserPages] = useState(1);

  const [weights, setWeights] = useState({
    interest: '2.5',
    affinity: '2.0',
    dwell: '1.5',
    engagement: '1.2',
    freshness: '3.0',
  });
  const [pinnedInput, setPinnedInput] = useState('');
  const [suppressedInput, setSuppressedInput] = useState('');

  const [dlqEntries, setDlqEntries] = useState<any[]>([]);

  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPages, setAuditPages] = useState(1);

  const loadData = useCallback(async (activeTab: Tab = tab) => {
    setLoading(true);
    try {
      if (activeTab === 'overview' || activeTab === 'analytics') {
        const anaRes = await api.get('/admin/analytics');
        setAnalytics(anaRes.data?.data || null);
      } else if (activeTab === 'moderation') {
        const modRes = await api.get(`/api/v1/blogs/moderation/queue?page=${modPage}&limit=20`);
        setModQueue(modRes.data?.data || []);
        setModPages(Number(modRes.data?.pages || 1));
      } else if (activeTab === 'reports') {
        const repRes = await api.get(`/api/v1/interactions/admin/reports?page=${repPage}&limit=20`);
        setReports(repRes.data?.data || []);
        setRepPages(Number(repRes.data?.pages || 1));
      } else if (activeTab === 'users') {
        const usersRes = await api.get(`/api/v1/auth/admin/users?q=${encodeURIComponent(userQuery.trim())}&page=${userPage}&limit=20`);
        setUsers(usersRes.data?.data || []);
        setUserPages(Number(usersRes.data?.pages || 1));
      } else if (activeTab === 'feed') {
        const res = await api.get('/api/v1/feed/admin/config');
        const cfg = res.data?.data;
        if (cfg) {
          if (cfg.weights) {
            setWeights({
              interest: String(cfg.weights.interest ?? 2.5),
              affinity: String(cfg.weights.affinity ?? 2.0),
              dwell: String(cfg.weights.dwell ?? 1.5),
              engagement: String(cfg.weights.engagement ?? 1.2),
              freshness: String(cfg.weights.freshness ?? 3.0),
            });
          }
          setPinnedInput(Array.isArray(cfg.pinnedPostIds) ? cfg.pinnedPostIds.join(', ') : '');
          setSuppressedInput(Array.isArray(cfg.suppressedTags) ? cfg.suppressedTags.join(', ') : '');
        }
      } else if (activeTab === 'dlq') {
        const res = await api.get('/admin/dlq?limit=50');
        setDlqEntries(res.data?.data || []);
      } else if (activeTab === 'audit') {
        const res = await api.get(`/admin/audit-logs?page=${auditPage}&limit=20`);
        setAuditLogs(res.data?.data || []);
        setAuditPages(Number(res.data?.pages || 1));
      }
    } catch (err: any) {
      Alert.alert('Admin Error', err?.response?.data?.message || 'Failed to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [tab, modPage, repPage, userQuery, userPage, auditPage]);

  useEffect(() => {
    if (user?.role === 'admin') {
      loadData(tab);
    } else {
      setLoading(false);
    }
  }, [user?.role, tab, loadData]);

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

  const handleUserStatus = async (id: string, accountStatus: 'active' | 'deactivated') => {
    try {
      await api.patch(`/api/v1/auth/admin/users/${id}/status`, { accountStatus });
      setUsers((prev) => prev.map((u) => (u._id === id ? { ...u, accountStatus } : u)));
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to update user status.');
    }
  };

  const handleUserRole = async (id: string, role: 'user' | 'admin') => {
    try {
      await api.patch(`/api/v1/auth/admin/users/${id}/role`, { role });
      setUsers((prev) => prev.map((u) => (u._id === id ? { ...u, role } : u)));
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to update user role.');
    }
  };

  const handleSaveFeedConfig = async () => {
    setBusy(true);
    try {
      const parseWeight = (raw: string, fallback: number) => {
        const trimmed = raw.trim();
        if (!trimmed) return fallback;
        const n = Number(trimmed);
        return Number.isFinite(n) && n >= 0 ? n : fallback;
      };
      const numericWeights = {
        interest: parseWeight(weights.interest, 2.5),
        affinity: parseWeight(weights.affinity, 2.0),
        dwell: parseWeight(weights.dwell, 1.5),
        engagement: parseWeight(weights.engagement, 1.2),
        freshness: parseWeight(weights.freshness, 3.0),
      };
      const pinnedPostIds = pinnedInput.split(',').map((s) => s.trim()).filter(Boolean);
      const suppressedTags = suppressedInput.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      await api.put('/api/v1/feed/admin/config', { weights: numericWeights, pinnedPostIds, suppressedTags });
      Alert.alert('Saved', 'Feed ranking configuration updated.');
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not update feed config.');
    } finally {
      setBusy(false);
    }
  };

  const handleReplayDlq = async (entryId: string) => {
    try {
      await api.post('/admin/dlq/replay', { entryId });
      setDlqEntries((prev) => prev.filter((e) => e.id !== entryId));
      Alert.alert('Replayed', 'Task queued for retry.');
    } catch {
      Alert.alert('Error', 'Failed to replay DLQ entry.');
    }
  };

  const handlePurgeDlq = () => {
    Alert.alert('Purge DLQ', 'Clear all dead-letter queue entries?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Purge',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete('/admin/dlq/purge');
            setDlqEntries([]);
          } catch {
            Alert.alert('Error', 'Failed to purge DLQ.');
          }
        },
      },
    ]);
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
    <View style={[styles.container, { paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style="light" />
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={ZuvoTheme.primary} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Admin Console</Text>
        <TouchableOpacity onPress={() => loadData(tab)}>
          <Ionicons name="refresh" size={20} color={ZuvoTheme.primary} />
        </TouchableOpacity>
      </View>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
          {ADMIN_TABS.map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[styles.tabPill, tab === t.id && styles.tabPillActive]}
              onPress={() => setTab(t.id)}
            >
              <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={ZuvoTheme.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {tab === 'overview' && (
            <View style={styles.grid}>
              <StatBox label="Total Users" value={analytics?.users?.total ?? '-'} />
              <StatBox label="Active Users" value={analytics?.users?.active ?? '-'} />
              <StatBox label="Suspended" value={analytics?.users?.suspended ?? '-'} />
              <StatBox label="Posts" value={analytics?.posts?.total ?? '-'} />
              <StatBox label="Flagged Posts" value={analytics?.posts?.flagged ?? '-'} />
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
              <PaginationBar page={modPage} pages={modPages} onPageChange={setModPage} />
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
                  {r.details ? <Text style={styles.mutedText}>{r.details}</Text> : null}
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
              <PaginationBar page={repPage} pages={repPages} onPageChange={setRepPage} />
            </View>
          )}

          {tab === 'users' && (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Search name, @username, or email..."
                  placeholderTextColor={ZuvoTheme.muted}
                  value={userQuery}
                  onChangeText={setUserQuery}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  style={styles.searchBtn}
                  onPress={() => {
                    if (userPage === 1) loadData('users');
                    else setUserPage(1);
                  }}
                >
                  <Text style={styles.searchBtnText}>Search</Text>
                </TouchableOpacity>
              </View>
              {users.map((u) => (
                <View key={u._id} style={styles.card}>
                  <Text style={styles.cardTitle}>{u.name || u.username} · @{u.username}</Text>
                  <Text style={styles.mutedText}>{u.email} · {u.role} · {u.accountStatus}</Text>
                  <View style={styles.actionRow}>
                    {u.accountStatus === 'active' ? (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.rejectBtn]}
                        onPress={() => handleUserStatus(u._id, 'deactivated')}
                      >
                        <Text style={styles.actionText}>Suspend</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.approveBtn]}
                        onPress={() => handleUserStatus(u._id, 'active')}
                      >
                        <Text style={styles.actionText}>Reactivate</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.neutralBtn]}
                      onPress={() => handleUserRole(u._id, u.role === 'admin' ? 'user' : 'admin')}
                    >
                      <Text style={styles.actionText}>
                        {u.role === 'admin' ? 'Demote' : 'Make Admin'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
              <PaginationBar page={userPage} pages={userPages} onPageChange={setUserPage} />
            </View>
          )}

          {tab === 'analytics' && (
            <View style={{ gap: 14 }}>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Trending User Interests</Text>
                {(analytics?.trendingInterests || []).length === 0 ? (
                  <Text style={styles.mutedText}>No interest signals yet.</Text>
                ) : (
                  (analytics?.trendingInterests || []).map((item: any) => (
                    <View key={item.tag} style={styles.metricRow}>
                      <Text style={{ color: ZuvoTheme.primary, fontSize: 13 }}>#{item.tag}</Text>
                      <Text style={{ color: '#10B981', fontWeight: '700', fontSize: 13 }}>{item.score}</Text>
                    </View>
                  ))
                )}
              </View>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Top Dwell Posts</Text>
                {(analytics?.topDwellPosts || []).length === 0 ? (
                  <Text style={styles.mutedText}>No dwell telemetry yet.</Text>
                ) : (
                  (analytics?.topDwellPosts || []).map((item: any) => (
                    <View key={item.postId} style={styles.metricRow}>
                      <Text style={styles.mutedText} numberOfLines={1}>{item.postId}</Text>
                      <Text style={{ color: ZuvoTheme.primary, fontSize: 13 }}>
                        {Math.round((item.dwellMs || 0) / 1000)}s dwell
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </View>
          )}

          {tab === 'feed' && (
            <View style={[styles.card, { gap: 12 }]}>
              <Text style={styles.cardTitle}>For You Ranking Weights & Overrides</Text>
              {(['interest', 'affinity', 'dwell', 'engagement', 'freshness'] as const).map((key) => (
                <View key={key} style={{ gap: 4 }}>
                  <Text style={styles.mutedText}>{key.toUpperCase()} WEIGHT</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={weights[key]}
                    onChangeText={(val) => setWeights((prev) => ({ ...prev, [key]: val }))}
                  />
                </View>
              ))}
              <View style={{ gap: 4 }}>
                <Text style={styles.mutedText}>PINNED POST IDS (COMMA-SEPARATED)</Text>
                <TextInput
                  style={styles.input}
                  value={pinnedInput}
                  onChangeText={setPinnedInput}
                  autoCapitalize="none"
                />
              </View>
              <View style={{ gap: 4 }}>
                <Text style={styles.mutedText}>SUPPRESSED TAGS (COMMA-SEPARATED)</Text>
                <TextInput
                  style={styles.input}
                  value={suppressedInput}
                  onChangeText={setSuppressedInput}
                  autoCapitalize="none"
                />
              </View>
              <TouchableOpacity style={styles.searchBtn} onPress={handleSaveFeedConfig} disabled={busy}>
                <Text style={styles.searchBtnText}>{busy ? 'Saving...' : 'Save Feed Config'}</Text>
              </TouchableOpacity>
            </View>
          )}

          {tab === 'dlq' && (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.cardTitle}>Dead-Letter Queue ({dlqEntries.length})</Text>
                {dlqEntries.length > 0 && (
                  <TouchableOpacity style={[styles.actionBtn, styles.rejectBtn]} onPress={handlePurgeDlq}>
                    <Text style={styles.actionText}>Purge All</Text>
                  </TouchableOpacity>
                )}
              </View>
              {dlqEntries.length === 0 ? (
                <Text style={styles.mutedText}>No failed tasks in dead-letter queue.</Text>
              ) : (
                dlqEntries.map((entry) => (
                  <View key={entry.id} style={styles.card}>
                    <Text style={styles.cardTitle}>{entry.task?.type || entry.id}</Text>
                    <Text style={styles.mutedText}>{entry.error || 'Unknown worker error'}</Text>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.approveBtn, { alignSelf: 'flex-start' }]}
                      onPress={() => handleReplayDlq(entry.id)}
                    >
                      <Text style={styles.actionText}>Replay Task</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          )}

          {tab === 'audit' && (
            <View style={{ gap: 10 }}>
              {auditLogs.length === 0 ? (
                <Text style={styles.mutedText}>No audit entries found.</Text>
              ) : (
                auditLogs.map((log, idx) => (
                  <View key={log._id || idx} style={styles.card}>
                    <Text style={styles.cardTitle}>{log.action}</Text>
                    <Text style={styles.mutedText}>
                      {log.resource} · {log.createdAt ? new Date(log.createdAt).toLocaleString() : ''}
                    </Text>
                  </View>
                ))
              )}
              <PaginationBar page={auditPage} pages={auditPages} onPageChange={setAuditPage} />
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function PaginationBar({
  page,
  pages,
  onPageChange,
}: {
  page: number;
  pages: number;
  onPageChange: (next: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
      <TouchableOpacity
        disabled={page <= 1}
        onPress={() => onPageChange(Math.max(1, page - 1))}
        style={[styles.actionBtn, styles.neutralBtn, page <= 1 && { opacity: 0.4 }]}
      >
        <Text style={styles.actionText}>Previous</Text>
      </TouchableOpacity>
      <Text style={styles.mutedText}>Page {page} of {pages}</Text>
      <TouchableOpacity
        disabled={page >= pages}
        onPress={() => onPageChange(page + 1)}
        style={[styles.actionBtn, styles.neutralBtn, page >= pages && { opacity: 0.4 }]}
      >
        <Text style={styles.actionText}>Next</Text>
      </TouchableOpacity>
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
  container: { flex: 1, backgroundColor: ZuvoTheme.background },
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
  tabText: { color: ZuvoTheme.muted, fontSize: 12, fontWeight: '700' },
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
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  input: {
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    color: ZuvoTheme.primary,
    fontSize: 13,
  },
  searchBtn: {
    backgroundColor: ZuvoTheme.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 42,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBtnText: { color: ZuvoTheme.primaryForeground, fontWeight: '700', fontSize: 13 },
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
