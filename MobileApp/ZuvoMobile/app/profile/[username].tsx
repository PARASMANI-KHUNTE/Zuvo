import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { ZuvoTheme } from '@/constants/theme';
import { excerpt, timeAgo } from '../../utils/format';
import { safeImageUri } from '../../utils/media';
import { ReportModal } from '../../components/ReportModal';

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
  accountMode?: string;
  professionalProfile?: {
    headline?: string;
    availability?: string;
    resumeUrl?: string;
    skills?: { name: string; endorsementsCount?: number }[];
    experience?: { title: string; company: string; period?: string; description?: string }[];
    portfolio?: { title: string; url: string; description?: string }[];
  };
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
  const [stats, setStats] = useState<any>({
    followersCount: 0,
    followingCount: 0,
    isFollowing: false,
    followStatus: 'none',
    isBlocked: false,
    isMuted: false,
  });
  const [posts, setPosts] = useState<any[]>([]);
  const [likedPosts, setLikedPosts] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [endorsements, setEndorsements] = useState<any[]>([]);
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'posts' | 'career' | 'media' | 'likes' | 'drafts'>('posts');
  const [reportOpen, setReportOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);

  const [listModal, setListModal] = useState<'followers' | 'following' | null>(null);
  const [listUsers, setListUsers] = useState<RelUser[]>([]);
  const [listLoading, setListLoading] = useState(false);

  const isOwnProfile = Boolean(
    currentUser?.username &&
    profile?.username &&
    currentUser.username.toLowerCase() === profile.username.toLowerCase()
  );

  const loadProfile = useCallback(async (isRefresh = false) => {
    if (!username) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const userRes = await api.get(`/api/v1/auth/profile/${encodeURIComponent(username)}`);
      const p = userRes.data?.data;
      setProfile(p || null);

      const userId = p?._id || p?.id;
      const isSelf = Boolean(currentUser?.id && userId && String(currentUser.id) === String(userId));
      if (userId) {
        const calls: Promise<any>[] = [
          api.get(`/api/v1/interactions/relationships/${userId}`),
          api.get(`/api/v1/blogs?author=${userId}`),
          api.get(`/api/v1/interactions/liked-posts/${userId}`),
          api.get(`/api/v1/interactions/endorsements/${userId}`),
          api.get(`/api/v1/interactions/recommendations/${userId}`),
        ];
        if (isSelf) {
          calls.push(api.get('/api/v1/blogs?author=me&status=draft&limit=50'));
        }
        const [relRes, postsRes, likedRes, endRes, recRes, draftsRes] = await Promise.allSettled(calls);
        if (relRes?.status === 'fulfilled' && relRes.value.data?.data) {
          setStats((prev: any) => ({ ...prev, ...relRes.value.data.data }));
        }
        if (postsRes?.status === 'fulfilled') {
          setPosts(postsRes.value.data?.data || []);
        }
        if (likedRes?.status === 'fulfilled') {
          setLikedPosts(likedRes.value.data?.data || []);
        }
        if (endRes?.status === 'fulfilled') {
          setEndorsements(endRes.value.data?.data || []);
        }
        if (recRes?.status === 'fulfilled') {
          setRecommendations(recRes.value.data?.data || []);
        }
        if (draftsRes && draftsRes.status === 'fulfilled') {
          setDrafts(draftsRes.value.data?.data || []);
        } else if (!isSelf) {
          setDrafts([]);
        }
      }
    } catch {
      setProfile(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [username, currentUser?.id]);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile])
  );

  const handleFollow = async () => {
    const userId = profile?._id || profile?.id;
    if (!userId || followLoading) return;
    setFollowLoading(true);
    try {
      const res = await api.post('/api/v1/interactions/follow', { userId });
      if (res.data?.success) {
        const nextStatus = res.data.status || 'none';
        const nowFollowing = nextStatus === 'following';
        setStats((prev: any) => ({
          ...prev,
          isFollowing: nowFollowing,
          followStatus: nextStatus,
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

  const openSafetyMenu = () => {
    const userId = profile?._id || profile?.id;
    if (!userId) return;
    Alert.alert(`@${profile?.username || 'user'}`, 'Safety Actions', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: stats.isMuted ? 'Unmute User' : 'Mute User',
        onPress: async () => {
          const res = await api.post('/api/v1/interactions/mute', { userId }).catch(() => null);
          if (res) {
            setStats((prev: any) => ({ ...prev, isMuted: Boolean(res.data?.muted) }));
          }
        },
      },
      {
        text: stats.isBlocked ? 'Unblock User' : 'Block User',
        style: 'destructive',
        onPress: async () => {
          const res = await api.post('/api/v1/interactions/block', { userId }).catch(() => null);
          if (res) {
            const blocked = Boolean(res.data?.blocked);
            setStats((prev: any) => ({
              ...prev,
              isBlocked: blocked,
              isFollowing: blocked ? false : prev.isFollowing,
              followStatus: blocked ? 'none' : prev.followStatus,
            }));
          }
        },
      },
      {
        text: 'Report User',
        style: 'destructive',
        onPress: () => setReportOpen(true),
      },
    ]);
  };

  const handlePublishDraft = async (draft: any) => {
    try {
      const res = await api.put(`/api/v1/blogs/${draft._id}`, { status: 'published' });
      if (res.data?.success) {
        setDrafts((prev) => prev.filter((d) => d._id !== draft._id));
        setPosts((prev) => [res.data.data, ...prev]);
        Alert.alert('Published', 'Your draft is now public.');
      }
    } catch {
      Alert.alert('Error', 'Could not publish draft.');
    }
  };

  const handleDeleteDraft = async (draftId: string) => {
    try {
      await api.delete(`/api/v1/blogs/${draftId}`);
      setDrafts((prev) => prev.filter((d) => d._id !== draftId));
    } catch {
      Alert.alert('Error', 'Could not delete draft.');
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
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TouchableOpacity
                  style={styles.outlineBtn}
                  onPress={() => router.push(`/messages?user=${profile._id || profile.id}` as Href)}
                >
                  <Text style={styles.outlineBtnText}>Message</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primaryBtn, (stats.isFollowing || stats.followStatus === 'requested') && styles.outlineBtn]}
                  onPress={handleFollow}
                  disabled={followLoading}>
                  <Text style={[styles.primaryBtnText, (stats.isFollowing || stats.followStatus === 'requested') && styles.outlineBtnText]}>
                    {stats.isFollowing ? 'Following' : stats.followStatus === 'requested' ? 'Requested' : 'Follow'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.outlineBtn, { paddingHorizontal: 10 }]} onPress={openSafetyMenu}>
                  <Ionicons name="ellipsis-horizontal" size={18} color={ZuvoTheme.primary} />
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
              <TouchableOpacity
                style={styles.metaItem}
                onPress={() => {
                  const raw = String(profile.website || '').trim();
                  const targetUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
                  Linking.openURL(targetUrl).catch(() => {});
                }}
              >
                <Ionicons name="link-outline" size={14} color={ZuvoTheme.secondary} />
                <Text style={[styles.metaText, { textDecorationLine: 'underline' }]}>{profile.website}</Text>
              </TouchableOpacity>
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

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            {(isOwnProfile ? (['posts', 'career', 'media', 'likes', 'drafts'] as const) : (['posts', 'career', 'media', 'likes'] as const)).map((t) => (
              <TouchableOpacity
                key={t}
                onPress={() => setActiveTab(t)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: 16,
                  backgroundColor: activeTab === t ? ZuvoTheme.primary : ZuvoTheme.surface,
                  borderWidth: 1,
                  borderColor: ZuvoTheme.border,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: activeTab === t ? ZuvoTheme.primaryForeground : ZuvoTheme.secondary }}>
                  {t === 'drafts' ? `Drafts (${drafts.length})` : t.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {activeTab === 'career' && (
            <View style={{ gap: 12 }}>
              {profile.professionalProfile?.availability && profile.professionalProfile.availability !== 'none' ? (
                <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, backgroundColor: 'rgba(16,185,129,0.18)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.4)' }}>
                  <Text style={{ color: '#34D399', fontSize: 11, fontWeight: '700' }}>
                    {profile.professionalProfile.availability.replace(/_/g, ' ').toUpperCase()}
                  </Text>
                </View>
              ) : null}
              {profile.professionalProfile?.headline ? (
                <View style={styles.postCard}>
                  <Text style={styles.postTitle}>{profile.professionalProfile.headline}</Text>
                  {profile.professionalProfile.resumeUrl ? (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                      onPress={() => {
                        const resumeUrl = profile.professionalProfile!.resumeUrl!.trim();
                        if (!/^(https?:)/i.test(resumeUrl)) return;
                        Linking.openURL(resumeUrl).catch(() => {});
                      }}
                    >
                      <Text style={styles.primaryBtnText}>View Resume / CV</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}

              <View style={styles.postCard}>
                <Text style={styles.postTitle}>Skills &amp; Endorsements</Text>
                {(!profile.professionalProfile?.skills || profile.professionalProfile.skills.length === 0) ? (
                  <Text style={styles.emptySub}>No skills added yet.</Text>
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    {profile.professionalProfile.skills.map((sk) => {
                      const found = endorsements.find((e) => e.skill === sk.name.toLowerCase());
                      const count = found ? found.count : sk.endorsementsCount || 0;
                      const viewerEndorsed = Boolean(found?.viewerEndorsed);
                      return (
                        <TouchableOpacity
                          key={sk.name}
                          disabled={isOwnProfile}
                          onPress={async () => {
                            try {
                              const res = await api.post('/api/v1/interactions/endorse', {
                                targetUserId: profile._id || profile.id,
                                skill: sk.name,
                              });
                              if (res.data?.success) {
                                loadProfile(true);
                              }
                            } catch (err: any) {
                              Alert.alert('Info', err?.response?.data?.message || 'Could not endorse skill.');
                            }
                          }}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            paddingHorizontal: 10,
                            paddingVertical: 6,
                            borderRadius: 99,
                            backgroundColor: viewerEndorsed ? 'rgba(16,185,129,0.2)' : ZuvoTheme.surfaceElevated,
                            borderWidth: 1,
                            borderColor: viewerEndorsed ? '#10B981' : ZuvoTheme.border,
                          }}
                        >
                          <Text style={{ color: ZuvoTheme.primary, fontSize: 12, fontWeight: '600' }}>{sk.name}</Text>
                          <Text style={{ color: '#34D399', fontSize: 11, fontWeight: '700' }}>+{count}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>

              {recommendations.length > 0 ? (
                <View style={styles.postCard}>
                  <Text style={styles.postTitle}>Recommendations ({recommendations.length})</Text>
                  {recommendations.map((rec) => (
                    <View key={rec._id} style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderColor: ZuvoTheme.border }}>
                      <Text style={{ color: ZuvoTheme.primary, fontSize: 12, fontWeight: '700' }}>
                        {rec.author?.name || 'Zuvo Member'} · {rec.relationship}
                      </Text>
                      <Text style={styles.postExcerpt}>{rec.content}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          )}

          {activeTab === 'posts' && (
            posts.length === 0 ? (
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
            )
          )}

          {activeTab === 'media' && (() => {
            const mediaPosts = posts.filter((p) => Array.isArray(p.media) && p.media.length > 0);
            if (mediaPosts.length === 0) {
              return (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptySub}>No media posts yet.</Text>
                </View>
              );
            }
            return (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {mediaPosts.map((post) => {
                  const first = post.media[0];
                  return (
                    <TouchableOpacity
                      key={post._id}
                      onPress={() => router.push(`/post/${post._id}` as Href)}
                      style={{
                        width: '48%',
                        aspectRatio: 1,
                        borderRadius: 14,
                        overflow: 'hidden',
                        backgroundColor: ZuvoTheme.surface,
                        borderWidth: 1,
                        borderColor: ZuvoTheme.border,
                        justifyContent: 'center',
                        alignItems: 'center',
                      }}
                    >
                      {first?.type === 'image' && first?.url ? (
                        <Image source={{ uri: first.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      ) : (
                        <View style={{ alignItems: 'center', gap: 4, padding: 8 }}>
                          <Ionicons name={first?.type === 'video' ? 'videocam-outline' : 'document-outline'} size={26} color={ZuvoTheme.primary} />
                          <Text style={{ color: ZuvoTheme.secondary, fontSize: 11 }} numberOfLines={1}>{post.title || first?.type}</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            );
          })()}

          {activeTab === 'likes' && (
            likedPosts.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptySub}>No liked posts yet.</Text>
              </View>
            ) : (
              likedPosts.map((post) => (
                <TouchableOpacity
                  key={post._id}
                  style={styles.postCard}
                  onPress={() => router.push(`/post/${post._id}` as Href)}>
                  {post.title ? <Text style={styles.postTitle}>{post.title}</Text> : null}
                  {post.content ? <Text style={styles.postExcerpt}>{excerpt(post.content, 120)}</Text> : null}
                  <Text style={styles.postTime}>{timeAgo(post.createdAt)}</Text>
                </TouchableOpacity>
              ))
            )
          )}

          {activeTab === 'drafts' && isOwnProfile && (
            drafts.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptySub}>No saved drafts yet.</Text>
              </View>
            ) : (
              drafts.map((draft) => (
                <View key={draft._id} style={styles.postCard}>
                  <Text style={{ color: '#F59E0B', fontSize: 11, fontWeight: '700', marginBottom: 4 }}>DRAFT</Text>
                  <Text style={styles.postTitle}>{draft.title}</Text>
                  {draft.content ? <Text style={styles.postExcerpt}>{excerpt(draft.content, 110)}</Text> : null}
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { paddingVertical: 6, paddingHorizontal: 12 }]}
                      onPress={() => router.push(`/post/edit/${draft._id}` as Href)}
                    >
                      <Text style={[styles.outlineBtnText, { fontSize: 12 }]}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { paddingVertical: 6, paddingHorizontal: 12 }]}
                      onPress={() => handlePublishDraft(draft)}
                    >
                      <Text style={[styles.primaryBtnText, { fontSize: 12 }]}>Publish</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { paddingVertical: 6, paddingHorizontal: 12, marginLeft: 'auto' }]}
                      onPress={() => handleDeleteDraft(draft._id)}
                    >
                      <Text style={{ color: ZuvoTheme.danger, fontSize: 12, fontWeight: '600' }}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )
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
                    <View style={[styles.listAvatar, { overflow: 'hidden' }]}>
                      {safeImageUri(item.avatar) ? (
                        <Image source={{ uri: safeImageUri(item.avatar)! }} style={{ width: '100%', height: '100%' }} />
                      ) : (
                        <Text style={styles.listAvatarText}>
                          {(item.name || item.username || 'Z').charAt(0).toUpperCase()}
                        </Text>
                      )}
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

      <ReportModal
        visible={reportOpen}
        targetType="user"
        targetId={(profile?._id || profile?.id || null) as string | null}
        onClose={() => setReportOpen(false)}
      />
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
