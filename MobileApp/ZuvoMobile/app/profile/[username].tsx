import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { ZuvoTheme } from '@/constants/theme';
import { excerpt, timeAgo } from '../../utils/format';
import { safeImageUri } from '../../utils/media';

interface ProfileUser {
  _id?: string;
  id?: string;
  name?: string;
  username?: string;
  avatar?: string | null;
  banner?: string | null;
  bio?: string;
  location?: string;
  website?: string;
}

interface RelUser {
  _id?: string;
  id?: string;
  name?: string;
  username?: string;
  avatar?: string | null;
  isFollowing?: boolean;
}

export default function UserProfileScreen() {
  const router = useRouter();
  const { username } = useLocalSearchParams<{ username: string }>();
  const { user: currentUser } = useAuth();

  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [stats, setStats] = useState({ followersCount: 0, followingCount: 0, isFollowing: false });
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);

  const [listModal, setListModal] = useState<'followers' | 'following' | null>(null);
  const [listUsers, setListUsers] = useState<RelUser[]>([]);
  const [listLoading, setListLoading] = useState(false);

  const loadProfile = useCallback(async (isRefresh = false) => {
    if (!username) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const userRes = await api.get(`/api/v1/auth/profile/${encodeURIComponent(username)}`);
      const p = userRes.data?.data;
      setProfile(p || null);

      const userId = p?._id || p?.id;
      if (userId) {
        const [relRes, postsRes] = await Promise.allSettled([
          api.get(`/api/v1/interactions/relationships/${userId}`),
          api.get(`/api/v1/blogs?author=${userId}`),
        ]);
        if (relRes.status === 'fulfilled' && relRes.value.data?.data) {
          setStats(relRes.value.data.data);
        }
        if (postsRes.status === 'fulfilled') {
          setPosts(postsRes.value.data?.data || []);
        }
      }
    } catch {
      setProfile(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [username]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleFollow = async () => {
    const userId = profile?._id || profile?.id;
    if (!userId || followLoading) return;
    setFollowLoading(true);
    try {
      const res = await api.post('/api/v1/interactions/follow', { userId });
      if (res.data?.success) {
        const nowFollowing = res.data.status === 'following';
        setStats((prev) => ({
          ...prev,
          isFollowing: nowFollowing,
          followersCount:
            nowFollowing && !prev.isFollowing
              ? prev.followersCount + 1
              : !nowFollowing && prev.isFollowing
                ? Math.max(0, prev.followersCount - 1)
                : prev.followersCount,
        }));
      }
    } finally {
      setFollowLoading(false);
    }
  };

  const openListModal = async (type: 'followers' | 'following') => {
    const userId = profile?._id || profile?.id;
    if (!userId) return;
    setListModal(type);
    setListLoading(true);
    try {
      const res = await api.get(`/api/v1/interactions/relationships/${userId}/${type}`);
      setListUsers(res.data?.data || []);
    } catch {
      setListUsers([]);
    } finally {
      setListLoading(false);
    }
  };

  const isOwnProfile =
    currentUser?.username &&
    profile?.username &&
    currentUser.username.toLowerCase() === profile.username.toLowerCase();

  if (loading) {
    return (
      <View style={styles.center}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={ZuvoTheme.primary} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.center}>
        <StatusBar style="light" />
        <Text style={styles.emptyTitle}>User not found</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={() => router.back()}>
          <Text style={styles.primaryBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadProfile(true)} tintColor={ZuvoTheme.primary} />
        }>
        <View style={styles.bannerWrap}>
          {safeImageUri(profile.banner) ? (
            <Image source={{ uri: safeImageUri(profile.banner)! }} style={styles.bannerImg} />
          ) : (
            <View style={styles.bannerPlaceholder} />
          )}
          <TouchableOpacity style={styles.backFloat} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color={ZuvoTheme.primary} />
          </TouchableOpacity>
        </View>

        <View style={styles.profileBody}>
          <View style={styles.avatarRow}>
            <View style={styles.avatarWrap}>
              {safeImageUri(profile.avatar) ? (
                <Image source={{ uri: safeImageUri(profile.avatar)! }} style={styles.avatarImg} />
              ) : (
                <Text style={styles.avatarLetter}>
                  {(profile.name || profile.username || 'Z').charAt(0).toUpperCase()}
                </Text>
              )}
            </View>

            {isOwnProfile ? (
              <TouchableOpacity style={styles.outlineBtn} onPress={() => router.push('/settings' as Href)}>
                <Text style={styles.outlineBtnText}>Edit Profile</Text>
              </TouchableOpacity>
            ) : (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  style={styles.outlineBtn}
                  onPress={() => router.push(`/messages?user=${profile._id || profile.id}` as Href)}
                >
                  <Text style={styles.outlineBtnText}>Message</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primaryBtn, stats.isFollowing && styles.outlineBtn]}
                  onPress={handleFollow}
                  disabled={followLoading}>
                  <Text style={[styles.primaryBtnText, stats.isFollowing && styles.outlineBtnText]}>
                    {stats.isFollowing ? 'Following' : 'Follow'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <Text style={styles.name}>{profile.name || profile.username}</Text>
          {profile.username ? <Text style={styles.handle}>@{profile.username}</Text> : null}
          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

          <View style={styles.metaRow}>
            {profile.location ? (
              <View style={styles.metaItem}>
                <Ionicons name="location-outline" size={14} color={ZuvoTheme.secondary} />
                <Text style={styles.metaText}>{profile.location}</Text>
              </View>
            ) : null}
            {profile.website ? (
              <View style={styles.metaItem}>
                <Ionicons name="link-outline" size={14} color={ZuvoTheme.secondary} />
                <Text style={styles.metaText}>{profile.website}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.statsRow}>
            <TouchableOpacity style={styles.statBox} onPress={() => openListModal('followers')}>
              <Text style={styles.statNum}>{stats.followersCount}</Text>
              <Text style={styles.statLabel}>Followers</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.statBox} onPress={() => openListModal('following')}>
              <Text style={styles.statNum}>{stats.followingCount}</Text>
              <Text style={styles.statLabel}>Following</Text>
            </TouchableOpacity>
            <View style={styles.statBox}>
              <Text style={styles.statNum}>{posts.length}</Text>
              <Text style={styles.statLabel}>Posts</Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Posts</Text>
          {posts.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptySub}>No posts published yet.</Text>
            </View>
          ) : (
            posts.map((post) => (
              <TouchableOpacity
                key={post._id}
                style={styles.postCard}
                onPress={() => router.push(`/post/${post._id}` as Href)}>
                {post.title ? <Text style={styles.postTitle}>{post.title}</Text> : null}
                {post.content ? <Text style={styles.postExcerpt}>{excerpt(post.content, 120)}</Text> : null}
                <Text style={styles.postTime}>{timeAgo(post.createdAt)}</Text>
              </TouchableOpacity>
            ))
          )}
        </View>
      </ScrollView>

      <Modal visible={listModal !== null} animationType="slide" transparent onRequestClose={() => setListModal(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {listModal === 'followers' ? 'Followers' : 'Following'}
              </Text>
              <TouchableOpacity onPress={() => setListModal(null)}>
                <Ionicons name="close" size={24} color={ZuvoTheme.primary} />
              </TouchableOpacity>
            </View>

            {listLoading ? (
              <ActivityIndicator style={{ marginVertical: 32 }} color={ZuvoTheme.primary} />
            ) : (
              <FlatList
                data={listUsers}
                keyExtractor={(item, idx) => item._id || item.id || String(idx)}
                ListEmptyComponent={<Text style={styles.emptySub}>No users to show.</Text>}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.listRow}
                    onPress={() => {
                      setListModal(null);
                      if (item.username) router.push(`/profile/${item.username}` as Href);
                    }}>
                    <View style={styles.listAvatar}>
                      <Text style={styles.listAvatarText}>
                        {(item.name || item.username || 'Z').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.listName}>{item.name || item.username}</Text>
                      {item.username ? <Text style={styles.listHandle}>@{item.username}</Text> : null}
                    </View>
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ZuvoTheme.background },
  center: { flex: 1, backgroundColor: ZuvoTheme.background, justifyContent: 'center', alignItems: 'center', gap: 12 },
  bannerWrap: { height: 160, backgroundColor: ZuvoTheme.surfaceSubtle, position: 'relative' },
  bannerImg: { width: '100%', height: '100%' },
  bannerPlaceholder: { flex: 1, backgroundColor: ZuvoTheme.surfaceElevated },
  backFloat: {
    position: 'absolute',
    top: 48,
    left: 16,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(10,10,11,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBody: { paddingHorizontal: 20, paddingBottom: 40 },
  avatarRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: -36, marginBottom: 12 },
  avatarWrap: {
    width: 78,
    height: 78,
    borderRadius: 20,
    backgroundColor: ZuvoTheme.surfaceElevated,
    borderWidth: 3,
    borderColor: ZuvoTheme.background,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarLetter: { color: ZuvoTheme.primary, fontSize: 30, fontWeight: 'bold' },
  primaryBtn: { backgroundColor: ZuvoTheme.primary, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 20 },
  primaryBtnText: { color: ZuvoTheme.primaryForeground, fontWeight: '700', fontSize: 14 },
  outlineBtn: {
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 20,
  },
  outlineBtnText: { color: ZuvoTheme.primary, fontWeight: '600', fontSize: 14 },
  name: { color: ZuvoTheme.primary, fontSize: 22, fontWeight: 'bold' },
  handle: { color: ZuvoTheme.secondary, fontSize: 14, marginTop: 2 },
  bio: { color: ZuvoTheme.accent, fontSize: 14, lineHeight: 20, marginTop: 10 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { color: ZuvoTheme.secondary, fontSize: 13 },
  statsRow: {
    flexDirection: 'row',
    gap: 24,
    paddingVertical: 16,
    marginVertical: 16,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  statBox: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  statNum: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: 'bold' },
  statLabel: { color: ZuvoTheme.secondary, fontSize: 13 },
  sectionTitle: { color: ZuvoTheme.primary, fontSize: 17, fontWeight: 'bold', marginBottom: 12 },
  postCard: {
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  postTitle: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  postExcerpt: { color: ZuvoTheme.secondary, fontSize: 13, lineHeight: 19, marginBottom: 6 },
  postTime: { color: ZuvoTheme.muted, fontSize: 12 },
  emptyBox: { padding: 24, alignItems: 'center', backgroundColor: ZuvoTheme.surface, borderRadius: 16 },
  emptyTitle: { color: ZuvoTheme.primary, fontSize: 18, fontWeight: 'bold' },
  emptySub: { color: ZuvoTheme.secondary, fontSize: 14, textAlign: 'center', paddingVertical: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: ZuvoTheme.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '70%',
    borderTopWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { color: ZuvoTheme.primary, fontSize: 18, fontWeight: 'bold' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  listAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: ZuvoTheme.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listAvatarText: { color: ZuvoTheme.primary, fontWeight: 'bold' },
  listName: { color: ZuvoTheme.primary, fontWeight: '600', fontSize: 15 },
  listHandle: { color: ZuvoTheme.secondary, fontSize: 13 },
});
