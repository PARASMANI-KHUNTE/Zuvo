import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, ScrollView, Alert, Image } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useRouter, Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useZuvoTheme } from '@/context/ThemeContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { ZuvoTheme } from '@/constants/theme';
import { safeImageUri } from '../../utils/media';
import api, { getActiveOrgContext, setActiveOrgContext, subscribeOrgContext } from '../../utils/api';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { theme } = useZuvoTheme();
  const { config, builtinPresets, savedPresets, applyPreset, isModuleEnabled } = useWorkspace();
  const [insights, setInsights] = useState<any | null>(null);
  const [myOrgs, setMyOrgs] = useState<any[]>([]);
  const [actingOrg, setActingOrg] = useState<{ orgId: string | null; orgName: string | null }>(() => getActiveOrgContext());

  useEffect(() => {
    const unsub = subscribeOrgContext(() => setActingOrg(getActiveOrgContext()));
    if (!user) return unsub;
    api.get('/api/v1/auth/me/creator-insights?window=30d')
      .then((res) => {
        if (res.data?.success) setInsights(res.data.data);
      })
      .catch(() => {});
    api.get('/api/v1/orgs/mine')
      .then((res) => {
        if (res.data?.success) setMyOrgs(res.data.data || []);
      })
      .catch(() => setMyOrgs([]));
    return unsub;
  }, [user]);

  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to log out of Zuvo?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            await logout();
            router.replace('/auth/login' as Href);
          }
        },
      ]
    );
  };

  const settingsItems = [
    { id: '0', title: 'View Public Profile', icon: 'person-circle-outline', onPress: () => user?.username ? router.push(`/profile/${user.username}` as Href) : router.push('/settings' as Href) },
    ...(isModuleEnabled('communities') ? [{ id: 'communities', title: 'Communities', icon: 'people-outline', onPress: () => router.push('/communities' as Href) }] : []),
    ...(isModuleEnabled('business_tools') ? [{ id: 'orgs', title: 'Organizations', icon: 'business-outline', onPress: () => router.push('/orgs' as Href) }] : []),
    ...(isModuleEnabled('jobs') ? [{ id: 'jobs', title: 'Jobs Board', icon: 'briefcase-outline', onPress: () => router.push('/jobs' as Href) }] : []),
    ...(isModuleEnabled('calls') ? [{ id: 'spaces', title: 'Audio Spaces', icon: 'radio-outline', onPress: () => router.push('/spaces' as Href) }] : []),
    ...(isModuleEnabled('live') ? [{ id: 'live', title: 'Go Live Streams', icon: 'videocam-outline', onPress: () => router.push('/live' as Href) }] : []),
    ...(isModuleEnabled('marketplace') ? [{ id: 'marketplace', title: 'Marketplace', icon: 'bag-handle-outline', onPress: () => router.push('/marketplace' as Href) }] : []),
    { id: 'workspace', title: 'Workspace & Presets', icon: 'grid-outline', onPress: () => router.push('/settings' as Href) },
    { id: 'saved', title: 'Saved Posts', icon: 'bookmark-outline', onPress: () => router.push('/saved' as Href) },
    ...(user?.role === 'admin' ? [{ id: 'admin', title: 'Admin Console', icon: 'shield-outline', onPress: () => router.push('/admin' as Href) }] : []),
    { id: '1', title: 'Account Settings', icon: 'person-outline', onPress: () => router.push('/settings' as Href) },
    { id: '2', title: 'Privacy & Security', icon: 'shield-checkmark-outline', onPress: () => router.push('/settings' as Href) },
    { id: '3', title: 'Notifications', icon: 'notifications-outline', onPress: () => router.push('/notifications' as Href) },
    { id: '4', title: 'Messages', icon: 'chatbubbles-outline', onPress: () => router.push('/messages' as Href) },
    { id: '5', title: 'About Zuvo', icon: 'information-circle-outline', onPress: () => Alert.alert('Zuvo Mobile', 'Version 1.0.0') },
  ];

  const avatarUri = safeImageUri(user?.avatar);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Profile Header */}
        <View style={[styles.header, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.avatarPlaceholder}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={{ width: '100%', height: '100%' }} />
            ) : (
              <Text style={styles.avatarText}>
                {user?.name?.charAt(0).toUpperCase() || 'Z'}
              </Text>
            )}
          </View>
          <Text style={[styles.nameText, { color: theme.primary }]}>{user?.name || 'Zuvo User'}</Text>
          {user?.username ? <Text style={[styles.handleText, { color: theme.secondary }]}>@{user.username}</Text> : null}
          <Text style={[styles.emailText, { color: theme.secondary }]}>{user?.email || 'user@zuvo.com'}</Text>

          <TouchableOpacity
            style={[styles.editProfileBtn, { backgroundColor: theme.surfaceSubtle, borderColor: theme.borderStrong }]}
            onPress={() => router.push('/settings' as Href)}
          >
            <Text style={[styles.editProfileBtnText, { color: theme.primary }]}>Edit Profile</Text>
          </TouchableOpacity>
        </View>

        {/* Quick Acting-As Org Switcher */}
        {myOrgs.length > 0 ? (
          <View style={{ paddingHorizontal: 20, paddingTop: 18 }}>
            <Text style={[styles.sectionTitle, { color: theme.primary, marginBottom: 10 }]}>Acting Identity</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <TouchableOpacity
                onPress={() => setActiveOrgContext(null, null)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 12,
                  borderWidth: 1,
                  backgroundColor: !actingOrg.orgId ? theme.primary : theme.surface,
                  borderColor: !actingOrg.orgId ? theme.primary : theme.borderStrong,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: !actingOrg.orgId ? theme.primaryForeground : theme.primary }}>
                  Personal
                </Text>
              </TouchableOpacity>
              {myOrgs.map((org) => {
                const active = actingOrg.orgId === org._id;
                return (
                  <TouchableOpacity
                    key={org._id}
                    onPress={() => setActiveOrgContext(org._id, org.name, { slug: org.slug, role: org.viewerRole, logo: org.logo })}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 12,
                      borderWidth: 1,
                      backgroundColor: active ? theme.primary : theme.surface,
                      borderColor: active ? theme.primary : theme.borderStrong,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: active ? theme.primaryForeground : theme.primary }}>
                      {org.name} ({org.viewerRole})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Quick Workspace Preset Bar */}
        <View style={{ paddingHorizontal: 20, paddingTop: 18 }}>
          <Text style={[styles.sectionTitle, { color: theme.primary, marginBottom: 10 }]}>Active Workspace Preset</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[...savedPresets, ...builtinPresets].map((preset) => {
              const pid = preset.presetId || preset.id;
              const active = config.activePresetId === pid;
              return (
                <TouchableOpacity
                  key={pid}
                  onPress={() => applyPreset(pid)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                    borderWidth: 1,
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.borderStrong,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: active ? theme.primaryForeground : theme.primary }}>
                    {preset.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Creator Insights (30d) */}
        {insights ? (
          <View style={{ paddingHorizontal: 20, paddingTop: 18 }}>
            <Text style={[styles.sectionTitle, { color: theme.primary, marginBottom: 8 }]}>Creator Insights (30d)</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 14, borderRadius: 14, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }}>
              <View style={{ alignItems: 'center' }}>
                <Text style={{ color: theme.primary, fontSize: 16, fontWeight: '700' }}>{insights.postsCount ?? 0}</Text>
                <Text style={{ color: theme.secondary, fontSize: 11 }}>Posts</Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text style={{ color: theme.primary, fontSize: 16, fontWeight: '700' }}>{insights.likesCount ?? 0}</Text>
                <Text style={{ color: theme.secondary, fontSize: 11 }}>Likes</Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text style={{ color: theme.primary, fontSize: 16, fontWeight: '700' }}>{insights.savesCount ?? 0}</Text>
                <Text style={{ color: theme.secondary, fontSize: 11 }}>Saves</Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text style={{ color: theme.primary, fontSize: 16, fontWeight: '700' }}>{insights.totalDwellMinutes ?? 0}m</Text>
                <Text style={{ color: theme.secondary, fontSize: 11 }}>Read</Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* Settings List */}
        <View style={styles.settingsSection}>
          <Text style={[styles.sectionTitle, { color: theme.primary }]}>Settings</Text>
          {settingsItems.map((item) => (
            <TouchableOpacity key={item.id} style={[styles.settingsItem, { borderColor: theme.border }]} onPress={item.onPress}>
              <View style={styles.settingsItemLeft}>
                <Ionicons name={item.icon as any} size={22} color={theme.secondary} />
                <Text style={[styles.settingsItemText, { color: theme.accent }]}>{item.title}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.muted} />
            </TouchableOpacity>
          ))}
        </View>

        {/* Logout Button */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={22} color="#EF4444" />
          <Text style={styles.logoutBtnText}>Log Out</Text>
        </TouchableOpacity>

        <Text style={styles.versionText}>Zuvo Mobile v1.0.0</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ZuvoTheme.background,
  },
  header: {
    alignItems: 'center',
    paddingVertical: 60,
    backgroundColor: ZuvoTheme.surface,
    borderBottomWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  avatarPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: ZuvoTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    overflow: 'hidden',
  },
  handleText: {
    fontSize: 14,
    color: ZuvoTheme.secondary,
    marginBottom: 2,
    fontWeight: '600',
  },
  avatarText: {
    fontSize: 40,
    fontWeight: 'bold',
    color: ZuvoTheme.primary,
  },
  nameText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: ZuvoTheme.primary,
    marginBottom: 4,
  },
  emailText: {
    fontSize: 14,
    color: ZuvoTheme.secondary,
    marginBottom: 20,
  },
  editProfileBtn: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
  },
  editProfileBtnText: {
    color: ZuvoTheme.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  settingsSection: {
    paddingHorizontal: 24,
    paddingTop: 32,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: ZuvoTheme.primary,
    marginBottom: 16,
  },
  settingsItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  settingsItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  settingsItemText: {
    fontSize: 16,
    color: ZuvoTheme.accent,
    fontWeight: '500',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 24,
    marginTop: 40,
    paddingVertical: 16,
    borderRadius: 16,
    backgroundColor: '#EF444410',
    borderWidth: 1,
    borderColor: '#EF444430',
  },
  logoutBtnText: {
    color: '#EF4444',
    fontSize: 16,
    fontWeight: 'bold',
  },
  versionText: {
    textAlign: 'center',
    color: ZuvoTheme.muted,
    fontSize: 12,
    marginTop: 24,
    marginBottom: 40,
  },
});
