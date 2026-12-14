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
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../utils/api';
import { ZuvoTheme } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';

export default function CommunityDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();

  const [community, setCommunity] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [selectedFlair, setSelectedFlair] = useState('');
  const [newPostContent, setNewPostContent] = useState('');
  const [posting, setPosting] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async (flair = selectedFlair) => {
    if (!slug) return;
    setLoading(true);
    try {
      const cRes = await api.get(`/api/v1/communities/${encodeURIComponent(slug)}`);
      const c = cRes.data?.data;
      setCommunity(c);
      const pRes = await api.get(`/api/v1/communities/${encodeURIComponent(slug)}/posts${flair ? `?flair=${encodeURIComponent(flair)}` : ''}`).catch(() => null);
      setPosts(pRes?.data?.data || []);
    } catch {
      setCommunity(null);
    } finally {
      setLoading(false);
    }
  }, [slug, selectedFlair]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const isMember = community?.viewerMembership?.status === 'ACTIVE';
  const isMod = ['OWNER', 'MODERATOR'].includes(community?.viewerMembership?.role);

  const handleJoinLeave = async () => {
    if (!community) return;
    try {
      if (isMember) {
        await api.post(`/api/v1/communities/${community.slug}/leave`);
      } else {
        await api.post(`/api/v1/communities/${community.slug}/join`);
      }
      loadAll();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Action failed.');
    }
  };

  const handlePublishPost = async () => {
    if (!community || !newPostContent.trim()) return;
    setPosting(true);
    try {
      await api.post('/api/v1/blogs', {
        postType: 'micro',
        content: newPostContent.trim(),
        status: 'published',
        communityId: community._id,
        ...(selectedFlair ? { postFlair: selectedFlair } : {}),
      });
      setNewPostContent('');
      loadAll();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not post.');
    } finally {
      setPosting(false);
    }
  };

  const handleModPost = async (postId: string, action: string) => {
    try {
      await api.patch(`/api/v1/communities/${community.slug}/posts/${postId}/moderate`, {
        action,
        ...(action === 'remove' ? { removalRuleId: community.rules?.[0] ? `Rule #${community.rules[0].order}` : 'Rule #1' } : {}),
      });
      loadAll();
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Moderation failed.');
    }
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={ZuvoTheme.primary} />
      </View>
    );
  }

  if (!community) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Text style={{ color: ZuvoTheme.secondary }}>Community not found.</Text>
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
        <Text style={[styles.topTitle, { color: theme.primary }]}>c/{community.slug}</Text>
        <TouchableOpacity onPress={handleJoinLeave}>
          <Text style={{ color: isMember ? '#34D399' : theme.primary, fontWeight: '700', fontSize: 13 }}>
            {isMember ? 'Joined' : 'Join'}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title}>{community.name}</Text>
          {community.description ? <Text style={styles.sub}>{community.description}</Text> : null}
          <Text style={styles.meta}>{community.membersCount || 1} members · {community.visibility}</Text>
        </View>

        {Array.isArray(community.rules) && community.rules.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.sectionHeader}>RULES</Text>
            {community.rules.map((r: any) => (
              <Text key={r.order} style={styles.sub}>{r.order}. {r.title}</Text>
            ))}
          </View>
        ) : null}

        {isMember ? (
          <View style={styles.card}>
            <TextInput
              style={styles.input}
              value={newPostContent}
              onChangeText={setNewPostContent}
              multiline
              placeholder={`Share with c/${community.slug}...`}
              placeholderTextColor={ZuvoTheme.muted}
            />
            <TouchableOpacity style={styles.postBtn} onPress={handlePublishPost} disabled={posting}>
              <Text style={styles.postBtnText}>{posting ? 'Posting...' : 'Post to Community'}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {Array.isArray(community.flairs) && community.flairs.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <TouchableOpacity onPress={() => { setSelectedFlair(''); loadAll(''); }} style={[styles.flairPill, !selectedFlair && styles.flairActive]}>
              <Text style={[styles.flairText, !selectedFlair && { color: '#000' }]}>All</Text>
            </TouchableOpacity>
            {community.flairs.map((f: string) => (
              <TouchableOpacity key={f} onPress={() => { setSelectedFlair(f); loadAll(f); }} style={[styles.flairPill, selectedFlair === f && styles.flairActive]}>
                <Text style={[styles.flairText, selectedFlair === f && { color: '#000' }]}>{f}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}

        {posts.length === 0 ? (
          <Text style={styles.empty}>No posts in this community yet.</Text>
        ) : (
          posts.map((post) => (
            <TouchableOpacity key={post._id} style={styles.card} onPress={() => router.push(`/post/${post._id}` as Href)}>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {post.isPinnedInCommunity ? <Text style={{ color: '#34D399', fontSize: 11, fontWeight: '700' }}>PINNED</Text> : null}
                {post.postFlair ? <Text style={{ color: '#C084FC', fontSize: 11, fontWeight: '700' }}>{post.postFlair}</Text> : null}
              </View>
              {post.title ? <Text style={styles.postTitle}>{post.title}</Text> : null}
              <Text style={styles.sub}>{post.content}</Text>
              {isMod ? (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <TouchableOpacity style={styles.modBtn} onPress={() => handleModPost(post._id, post.isPinnedInCommunity ? 'unpin' : 'pin')}>
                    <Text style={styles.modBtnText}>{post.isPinnedInCommunity ? 'Unpin' : 'Pin'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modBtn} onPress={() => handleModPost(post._id, post.commentsLocked ? 'unlock_comments' : 'lock_comments')}>
                    <Text style={styles.modBtnText}>{post.commentsLocked ? 'Unlock' : 'Lock'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.modBtn, { borderColor: '#F43F5E' }]} onPress={() => handleModPost(post._id, 'remove')}>
                    <Text style={[styles.modBtnText, { color: '#FB7185' }]}>Remove</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { fontSize: 17, fontWeight: '700' },
  content: { padding: 18, gap: 10 },
  card: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 14, padding: 14, gap: 6 },
  title: { color: ZuvoTheme.primary, fontSize: 19, fontWeight: '800' },
  postTitle: { color: ZuvoTheme.primary, fontSize: 15, fontWeight: '700' },
  sub: { color: ZuvoTheme.secondary, fontSize: 13 },
  meta: { color: ZuvoTheme.muted, fontSize: 11 },
  sectionHeader: { color: ZuvoTheme.secondary, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  input: { backgroundColor: ZuvoTheme.surfaceElevated, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: ZuvoTheme.primary, fontSize: 13, minHeight: 60 },
  postBtn: { backgroundColor: ZuvoTheme.primary, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  postBtnText: { color: ZuvoTheme.primaryForeground, fontSize: 12, fontWeight: '700' },
  flairPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border },
  flairActive: { backgroundColor: ZuvoTheme.primary },
  flairText: { color: ZuvoTheme.secondary, fontSize: 12, fontWeight: '700' },
  modBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: ZuvoTheme.borderStrong },
  modBtnText: { color: ZuvoTheme.primary, fontSize: 11, fontWeight: '700' },
  empty: { color: ZuvoTheme.muted, fontSize: 13, textAlign: 'center', marginTop: 20 },
});
