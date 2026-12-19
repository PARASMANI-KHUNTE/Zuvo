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
import api, { getActiveOrgContext, setActiveOrgContext } from '../../utils/api';
import { ZuvoTheme } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';

const ROLES = ['ADMIN', 'CONTENT_EDITOR', 'MODERATOR', 'RECRUITER', 'ANALYST'];

export default function OrgDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();

  const [org, setOrg] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [tab, setTab] = useState<'posts' | 'team' | 'jobs'>('posts');
  const [loading, setLoading] = useState(true);
  const [inviteUsername, setInviteUsername] = useState('');
  const [inviteRole, setInviteRole] = useState('CONTENT_EDITOR');
  const [jobTitle, setJobTitle] = useState('');
  const [jobDesc, setJobDesc] = useState('');

  const loadOrg = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    try {
      const res = await api.get(`/api/v1/orgs/${encodeURIComponent(slug)}`);
      const data = res.data?.data;
      setOrg(data);
      if (data?._id) {
        const jRes = await api.get(`/api/v1/jobs?orgId=${data._id}`).catch(() => null);
        setJobs(jRes?.data?.data || []);
        if (data.viewerRole) {
          const mRes = await api.get(`/api/v1/orgs/${data._id}/members`, {
            headers: { 'X-Act-As-Org': data._id },
          }).catch(() => null);
          setMembers(mRes?.data?.data || []);
        }
      }
    } catch {
      setOrg(null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadOrg();
  }, [loadOrg]);

  const isActing = org && getActiveOrgContext().orgId === org._id;
  const canManageRoles = ['OWNER', 'ADMIN'].includes(org?.viewerRole);
  const canManageJobs = ['OWNER', 'ADMIN', 'RECRUITER'].includes(org?.viewerRole);

  const handleInvite = async () => {
    if (!org || !inviteUsername.trim()) return;
    try {
      await api.post(
        `/api/v1/orgs/${org._id}/members`,
        { username: inviteUsername.trim().replace(/^@/, ''), role: inviteRole },
        { headers: { 'X-Act-As-Org': org._id } }
      );
      setInviteUsername('');
      loadOrg();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not add team member.');
    }
  };

  const handleCreateJob = async () => {
    if (!org || !jobTitle.trim() || !jobDesc.trim()) return;
    try {
      await api.post(
        '/api/v1/jobs',
        { title: jobTitle.trim(), description: jobDesc.trim(), workplaceType: 'remote' },
        { headers: { 'X-Act-As-Org': org._id } }
      );
      setJobTitle('');
      setJobDesc('');
      loadOrg();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not publish job.');
    }
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={ZuvoTheme.primary} />
      </View>
    );
  }

  if (!org) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Text style={{ color: ZuvoTheme.secondary }}>Organization not found.</Text>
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
        <Text style={[styles.topTitle, { color: theme.primary }]} numberOfLines={1}>{org.name}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerCard}>
          <Text style={styles.orgName}>{org.name}</Text>
          {org.tagline ? <Text style={styles.orgSub}>{org.tagline}</Text> : null}
          <Text style={styles.orgMeta}>{org.membersCount || 1} members {org.viewerRole ? `· Your role: ${org.viewerRole}` : ''}</Text>
          {org.viewerRole ? (
            <TouchableOpacity
              style={[styles.actionBtn, isActing && { backgroundColor: '#10B981' }]}
              onPress={() => {
                setActiveOrgContext(
                  isActing ? null : org._id,
                  isActing ? null : org.name,
                  isActing ? undefined : { slug: org.slug, role: org.viewerRole, logo: org.logo }
                );
                loadOrg();
              }}
            >
              <Text style={[styles.actionBtnText, isActing && { color: '#000' }]}>
                {isActing ? 'Acting As Organization' : 'Act As Organization'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          {(['posts', 'jobs', ...(org.viewerRole ? ['team'] : [])] as const).map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => setTab(t as any)}
              style={[styles.tabPill, tab === t && styles.tabPillActive]}
            >
              <Text style={[styles.tabText, tab === t && { color: '#000' }]}>{t.toUpperCase()}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'posts' && (
          (!org.posts || org.posts.length === 0) ? (
            <Text style={styles.empty}>No organization posts yet.</Text>
          ) : (
            org.posts.map((p: any) => (
              <View key={p._id} style={styles.card}>
                {p.title ? <Text style={styles.cardTitle}>{p.title}</Text> : null}
                <Text style={styles.cardSub}>{p.content}</Text>
              </View>
            ))
          )
        )}

        {tab === 'jobs' && (
          <View style={{ gap: 10 }}>
            {canManageJobs ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Post New Opening</Text>
                <TextInput style={styles.input} value={jobTitle} onChangeText={setJobTitle} placeholder="Job Title" placeholderTextColor={ZuvoTheme.muted} />
                <TextInput style={styles.input} value={jobDesc} onChangeText={setJobDesc} placeholder="Role Description" placeholderTextColor={ZuvoTheme.muted} />
                <TouchableOpacity style={styles.actionBtn} onPress={handleCreateJob}>
                  <Text style={styles.actionBtnText}>Publish Job</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {jobs.map((job) => (
              <View key={job._id} style={styles.card}>
                <Text style={styles.cardTitle}>{job.title}</Text>
                <Text style={styles.cardSub}>{job.workplaceType} · {job.applicationsCount || 0} applicants</Text>
              </View>
            ))}
          </View>
        )}

        {tab === 'team' && org.viewerRole ? (
          <View style={{ gap: 10 }}>
            {canManageRoles ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Add Team Member</Text>
                <TextInput style={styles.input} value={inviteUsername} onChangeText={setInviteUsername} autoCapitalize="none" placeholder="@username" placeholderTextColor={ZuvoTheme.muted} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginVertical: 6 }}>
                  {ROLES.map((r) => (
                    <TouchableOpacity key={r} onPress={() => setInviteRole(r)} style={[styles.tabPill, inviteRole === r && styles.tabPillActive]}>
                      <Text style={[styles.tabText, inviteRole === r && { color: '#000' }]}>{r}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <TouchableOpacity style={styles.actionBtn} onPress={handleInvite}>
                  <Text style={styles.actionBtnText}>Add Member</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {members.map((m) => (
              <View key={m._id} style={styles.card}>
                <Text style={styles.cardTitle}>{m.user?.name || 'Member'} (@{m.user?.username})</Text>
                <Text style={styles.cardSub}>{m.role} · {m.status}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { fontSize: 17, fontWeight: '700' },
  content: { padding: 18, gap: 12 },
  headerCard: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 16, padding: 16, gap: 6 },
  orgName: { color: ZuvoTheme.primary, fontSize: 20, fontWeight: '800' },
  orgSub: { color: ZuvoTheme.secondary, fontSize: 13 },
  orgMeta: { color: ZuvoTheme.muted, fontSize: 12 },
  actionBtn: { marginTop: 8, backgroundColor: ZuvoTheme.primary, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center' },
  actionBtnText: { color: ZuvoTheme.primaryForeground, fontWeight: '700', fontSize: 12 },
  tabPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border },
  tabPillActive: { backgroundColor: ZuvoTheme.primary },
  tabText: { color: ZuvoTheme.secondary, fontSize: 11, fontWeight: '700' },
  card: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 14, padding: 14, gap: 4 },
  cardTitle: { color: ZuvoTheme.primary, fontSize: 14, fontWeight: '700' },
  cardSub: { color: ZuvoTheme.secondary, fontSize: 12 },
  input: { backgroundColor: ZuvoTheme.surfaceElevated, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, color: ZuvoTheme.primary, fontSize: 13, marginTop: 6 },
  empty: { color: ZuvoTheme.muted, fontSize: 13, textAlign: 'center', marginTop: 20 },
});
