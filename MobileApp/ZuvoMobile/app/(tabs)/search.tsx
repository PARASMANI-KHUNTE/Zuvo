import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  RefreshControl,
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
import api from '../../utils/api';
import { useWorkspace } from '@/context/WorkspaceContext';
import { ModuleGuardView } from '@/components/ModuleGuardView';
import { ZuvoTheme } from '@/constants/theme';
import { excerpt, timeAgo } from '../../utils/format';
import { safeImageUri } from '../../utils/media';
import { SkeletonLoader } from '../../components/SkeletonLoader';

type SearchTab = 'posts' | 'users';

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isModuleEnabled } = useWorkspace();
  const exploreEnabled = isModuleEnabled('explore');
  const [query, setQuery] = useState('');
  const [searchType, setSearchType] = useState<SearchTab>('posts');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [trending, setTrending] = useState<any[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<any[]>([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [followStatusMap, setFollowStatusMap] = useState<Record<string, 'following' | 'requested' | 'none'>>({});

  const loadDiscovery = useCallback(async () => {
    if (!exploreEnabled) {
      setDiscoveryLoading(false);
      return;
    }
    setDiscoveryLoading(true);
    try {
      const [trendRes, usersRes] = await Promise.allSettled([
        api.get('/api/v1/search/trending'),
        api.get('/api/v1/search/suggested-users'),
      ]);
      if (trendRes.status === 'fulfilled') {
        setTrending(trendRes.value.data?.data || []);
      }
      if (usersRes.status === 'fulfilled') {
        setSuggestedUsers(usersRes.value.data?.data || []);
      }
    } finally {
      setDiscoveryLoading(false);
    }
  }, [exploreEnabled]);

  useEffect(() => {
    loadDiscovery();
  }, [loadDiscovery]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!exploreEnabled || trimmed.length < 2) {
      setResults([]);
      setSearchError(null);
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setSearchError(null);
      try {
        const res = await api.get(
          `/api/v1/search?q=${encodeURIComponent(trimmed)}&type=${searchType}`
        );
        const payload = res.data?.data;
        if (Array.isArray(payload)) {
          setResults(payload);
        } else if (payload && typeof payload === 'object') {
          setResults(searchType === 'users' ? payload.users || [] : payload.posts || []);
        } else {
          setResults([]);
        }
      } catch {
        setResults([]);
        setSearchError('Search failed. Pull to refresh or try again.');
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [query, searchType, exploreEnabled]);

  const handleFollow = async (userId: string) => {
    if (!userId) return;
    try {
      const res = await api.post('/api/v1/interactions/follow', { userId });
      if (res.data?.success) {
        const nextStatus = (res.data.status || 'none') as 'following' | 'requested' | 'none';
        setFollowStatusMap((prev) => ({
          ...prev,
          [userId]: nextStatus,
        }));
      }
    } catch {
      // ignore transient follow error
    }
  };

  if (!exploreEnabled) {
    return <ModuleGuardView moduleId="explore" />;
  }

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Explore</Text>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={ZuvoTheme.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search posts, people, or tags..."
            placeholderTextColor={ZuvoTheme.muted}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={ZuvoTheme.secondary} />
            </TouchableOpacity>
          )}
        </View>

        {query.trim().length > 0 && (
          <View style={styles.tabRow}>
            {(['posts', 'users'] as SearchTab[]).map((tab) => (
              <TouchableOpacity
                key={tab}
                style={[styles.tabPill, searchType === tab && styles.tabPillActive]}
                onPress={() => setSearchType(tab)}>
                <Text style={[styles.tabText, searchType === tab && styles.tabTextActive]}>
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={discoveryLoading && !query} onRefresh={loadDiscovery} tintColor={ZuvoTheme.primary} />
        }>
        {query.trim().length >= 2 ? (
          loading ? (
            <SkeletonLoader count={3} />
          ) : searchError ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>{searchError}</Text>
            </View>
          ) : results.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No {searchType} found for &ldquo;{query.trim()}&rdquo;.</Text>
            </View>
          ) : (
            results.map((item, idx) => {
              if (searchType === 'users') {
                const uid = item._id || item.id;
                const status = followStatusMap[uid] ?? item.followStatus ?? (item.isFollowing ? 'following' : 'none');
                const isActive = status === 'following' || status === 'requested';
                const avatarUri = safeImageUri(item.avatar);
                return (
                  <TouchableOpacity
                    key={uid || idx}
                    style={styles.userRow}
                    onPress={() => item.username && router.push(`/profile/${item.username}` as Href)}>
                    <View style={styles.avatar}>
                      {avatarUri ? (
                        <Image source={{ uri: avatarUri }} style={{ width: 42, height: 42, borderRadius: 21 }} />
                      ) : (
                        <Text style={styles.avatarText}>
                          {(item.name || item.username || 'Z').charAt(0).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.userName}>{item.name || item.username}</Text>
                      {item.username ? <Text style={styles.userHandle}>@{item.username}</Text> : null}
                    </View>
                    <TouchableOpacity
                      style={[styles.followBtn, isActive && styles.followingBtn]}
                      onPress={() => handleFollow(uid)}>
                      <Text style={[styles.followBtnText, isActive && styles.followingBtnText]}>
                        {status === 'following' ? 'Following' : status === 'requested' ? 'Requested' : 'Follow'}
                      </Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              }

              return (
                <TouchableOpacity
                  key={item._id || idx}
                  style={styles.postCard}
                  onPress={() => router.push(`/post/${item._id}` as Href)}>
                  {item.title ? <Text style={styles.postTitle}>{item.title}</Text> : null}
                  {item.content ? <Text style={styles.postBody}>{excerpt(item.content, 130)}</Text> : null}
                  <Text style={styles.postMeta}>
                    {item.author?.name || item.author?.username || 'Author'} · {timeAgo(item.createdAt)}
                  </Text>
                </TouchableOpacity>
              );
            })
          )
        ) : (
          <>
            <Text style={styles.sectionTitle}>Trending Topics</Text>
            {discoveryLoading ? (
              <SkeletonLoader count={2} />
            ) : trending.length === 0 ? (
              <Text style={styles.mutedText}>No trending topics yet.</Text>
            ) : (
              <View style={styles.trendingWrap}>
                {trending.map((t, idx) => {
                  const label = typeof t === 'string' ? t : t.tag || t.topic || t._id || t.title;
                  return (
                    <TouchableOpacity
                      key={label || idx}
                      style={styles.trendingChip}
                      onPress={() => {
                        setSearchType('posts');
                        setQuery(String(label));
                      }}>
                      <Text style={styles.trendingText}>#{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            <Text style={[styles.sectionTitle, { marginTop: 28 }]}>Suggested Creators</Text>
            {suggestedUsers.length === 0 ? (
              <Text style={styles.mutedText}>No suggestions right now.</Text>
            ) : (
              suggestedUsers.map((u, idx) => {
                const uid = u._id || u.id;
                const status = followStatusMap[uid] ?? u.followStatus ?? (u.isFollowing ? 'following' : 'none');
                const isActive = status === 'following' || status === 'requested';
                const avatarUri = safeImageUri(u.avatar);
                return (
                  <TouchableOpacity
                    key={uid || idx}
                    style={styles.userRow}
                    onPress={() => u.username && router.push(`/profile/${u.username}` as Href)}>
                    <View style={styles.avatar}>
                      {avatarUri ? (
                        <Image source={{ uri: avatarUri }} style={{ width: 42, height: 42, borderRadius: 21 }} />
                      ) : (
                        <Text style={styles.avatarText}>
                          {(u.name || u.username || 'Z').charAt(0).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.userName}>{u.name || u.username}</Text>
                      {u.username ? <Text style={styles.userHandle}>@{u.username}</Text> : null}
                    </View>
                    <TouchableOpacity
                      style={[styles.followBtn, isActive && styles.followingBtn]}
                      onPress={() => handleFollow(uid)}>
                      <Text style={[styles.followBtnText, isActive && styles.followingBtnText]}>
                        {status === 'following' ? 'Following' : status === 'requested' ? 'Requested' : 'Follow'}
                      </Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ZuvoTheme.background },
  header: { paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1, borderColor: ZuvoTheme.border, gap: 12 },
  headerTitle: { color: ZuvoTheme.primary, fontSize: 24, fontWeight: 'bold' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    paddingHorizontal: 14,
    height: 46,
    gap: 10,
  },
  searchInput: { flex: 1, color: ZuvoTheme.primary, fontSize: 15 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  tabPillActive: { backgroundColor: ZuvoTheme.primary, borderColor: ZuvoTheme.primary },
  tabText: { color: ZuvoTheme.secondary, fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: ZuvoTheme.primaryForeground },
  content: { padding: 20, paddingBottom: 40 },
  sectionTitle: { color: ZuvoTheme.primary, fontSize: 17, fontWeight: 'bold', marginBottom: 12 },
  mutedText: { color: ZuvoTheme.secondary, fontSize: 14 },
  trendingWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  trendingChip: {
    backgroundColor: ZuvoTheme.surface,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  trendingText: { color: ZuvoTheme.primary, fontSize: 13, fontWeight: '600' },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: ZuvoTheme.surface,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: ZuvoTheme.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: ZuvoTheme.primary, fontWeight: 'bold', fontSize: 16 },
  userName: { color: ZuvoTheme.primary, fontWeight: '600', fontSize: 15 },
  userHandle: { color: ZuvoTheme.secondary, fontSize: 13 },
  followBtn: { backgroundColor: ZuvoTheme.primary, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  followingBtn: { backgroundColor: ZuvoTheme.surfaceSubtle, borderWidth: 1, borderColor: ZuvoTheme.borderStrong },
  followBtnText: { color: ZuvoTheme.primaryForeground, fontWeight: '700', fontSize: 13 },
  followingBtnText: { color: ZuvoTheme.primary },
  tagCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: ZuvoTheme.surface,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  tagTitle: { color: ZuvoTheme.primary, fontSize: 15, fontWeight: '700' },
  tagCount: { color: ZuvoTheme.secondary, fontSize: 13 },
  postCard: {
    backgroundColor: ZuvoTheme.surface,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  postTitle: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  postBody: { color: ZuvoTheme.secondary, fontSize: 13, lineHeight: 19, marginBottom: 6 },
  postMeta: { color: ZuvoTheme.muted, fontSize: 12 },
  emptyBox: { padding: 32, alignItems: 'center' },
  emptyText: { color: ZuvoTheme.secondary, fontSize: 14 },
});
