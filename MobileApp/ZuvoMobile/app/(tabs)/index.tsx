import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Dimensions, RefreshControl, ActivityIndicator } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useRouter, Href, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../utils/api';
import { useZuvoTheme } from '../../context/ThemeContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { ZuvoTheme } from '@/constants/theme';
import { FeedPostCard, FeedPostItem } from '../../components/FeedPostCard';
import { SkeletonLoader } from '../../components/SkeletonLoader';
import { StoryBar } from '../../components/StoryBar';
import { ActingOrgBanner } from '../../components/ActingOrgBanner';

const { width } = Dimensions.get('window');

const PAGE_SIZE = 10;

export default function HomeScreen() {
  const { user } = useAuth();
  const { theme } = useZuvoTheme();
  const { config, isModuleEnabled } = useWorkspace();
  const { unreadCount } = useSocket();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const showFeed = isModuleEnabled('feed') && config.homeWidgets?.forYouFeed !== false;

  const [feed, setFeed] = useState<FeedPostItem[]>([]);
  const [feedMode, setFeedMode] = useState<'latest' | 'following' | 'for-you'>('latest');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const fetchFeed = useCallback(async (pageNum: number, isRefresh = false) => {
    if (!showFeed) {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;

    if (isRefresh) setRefreshing(true);
    else if (pageNum === 1) setLoading(true);
    else setLoadingMore(true);

    try {
      const endpoint = feedMode === 'for-you'
        ? `/api/v1/feed/for-you?page=${pageNum}&limit=${PAGE_SIZE}`
        : feedMode === 'following'
          ? `/api/v1/feed?page=${pageNum}&limit=${PAGE_SIZE}`
          : `/api/v1/blogs?page=${pageNum}&limit=${PAGE_SIZE}`;
      const res = await api.get(endpoint);
      const payload = res.data || {};
      const items: FeedPostItem[] = Array.isArray(payload.data) ? payload.data : [];
      setFeed(prev => (pageNum === 1 ? items : [...prev, ...items]));
      setHasMore(
        typeof payload.pages === 'number' ? pageNum < payload.pages : items.length === PAGE_SIZE
      );
      setPage(pageNum);
      setError(null);
    } catch (err: any) {
      const message = err?.response?.data?.message || 'Could not load your feed.';
      if (pageNum === 1) setError(message);
    } finally {
      inFlight.current = false;
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, [feedMode, showFeed]);

  // Refresh whenever the screen regains focus (e.g. returning from compose).
  useFocusEffect(
    useCallback(() => {
      fetchFeed(1, true);
    }, [fetchFeed])
  );

  const handleLoadMore = () => {
    if (loading || loadingMore || !hasMore) return;
    fetchFeed(page + 1);
  };

  const allFeatures = [
    { id: '1', mod: 'feed' as const, title: 'Start a Blog', icon: 'create-outline', color: theme.primary, onPress: () => router.push('/compose' as Href) },
    { id: 'shorts', mod: 'shorts' as const, title: 'Watch Shorts', icon: 'film-outline', color: theme.accent, onPress: () => router.push('/(tabs)/shorts' as Href) },
    { id: '2', mod: 'feed' as const, title: 'Saved', icon: 'bookmark-outline', color: theme.success, onPress: () => router.push('/saved' as Href) },
    { id: '3', mod: 'chat' as const, title: 'Direct Messages', icon: 'chatbubbles-outline', color: theme.info, onPress: () => router.push('/messages' as Href) },
    { id: 'explore', mod: 'explore' as const, title: 'Discover', icon: 'compass-outline', color: theme.accent, onPress: () => router.push('/(tabs)/search' as Href) },
    { id: '4', mod: null, title: 'Workspace & Settings', icon: 'settings-outline', color: theme.secondary, onPress: () => router.push('/settings' as Href) },
  ];
  const features = allFeatures.filter((item) => !item.mod || isModuleEnabled(item.mod));

  const renderHeader = () => (
    <View>
      <BlurView intensity={20} style={styles.featuredCard}>
        <Text style={styles.featuredTitle}>Ready to connect?</Text>
        <Text style={styles.featuredSubtitle}>Share your thoughts with the Zuvo community today.</Text>
        <TouchableOpacity style={styles.featuredBtn} onPress={() => router.push('/compose' as Href)}>
          <Text style={styles.featuredBtnText}>Create Post</Text>
          <Ionicons name="add-circle" size={20} color={ZuvoTheme.primaryForeground} />
        </TouchableOpacity>
      </BlurView>

      <Text style={styles.sectionTitle}>Explore Features</Text>
      <View style={styles.grid}>
        {features.map((item) => (
          <TouchableOpacity key={item.id} style={styles.gridItem} onPress={item.onPress}>
            <View style={[styles.iconContainer, { backgroundColor: `${item.color}20` }]}>
              <Ionicons name={item.icon as any} size={28} color={item.color} />
            </View>
            <Text style={styles.gridText}>{item.title}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <StoryBar />

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <Text style={[styles.sectionTitle, { color: theme.primary, marginBottom: 0 }]}>Your Feed</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {(['latest', 'following', 'for-you'] as const).map((m) => (
            <TouchableOpacity
              key={m}
              onPress={() => setFeedMode(m)}
              style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: feedMode === m ? theme.primary : theme.surfaceSubtle }}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: feedMode === m ? theme.primaryForeground : theme.secondary }}>
                {m === 'for-you' ? 'For You' : m === 'following' ? 'Following' : 'Latest'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />

      <View style={styles.header}>
        <View>
          <Text style={[styles.welcomeText, { color: theme.secondary }]}>Hello,</Text>
          <Text style={[styles.userNameText, { color: theme.primary }]}>{user?.name || 'Zuvonator'}</Text>
        </View>
        <TouchableOpacity style={[styles.notificationBtn, { backgroundColor: theme.surface, borderColor: theme.borderStrong }]} onPress={() => router.push('/notifications' as Href)}>
          <Ionicons name="notifications-outline" size={24} color={theme.primary} />
          {unreadCount > 0 && (
            <View style={styles.notificationBadge}>
              <Text style={styles.notificationBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      <ActingOrgBanner />

      <FlatList
        data={!showFeed || loading || error ? [] : feed}
        keyExtractor={(item) => item._id}
        renderItem={({ item }) => <FeedPostCard item={item} />}
        ListHeaderComponent={renderHeader}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchFeed(1, true)} tintColor={ZuvoTheme.primary} colors={[ZuvoTheme.primary]} />
        }
        ListEmptyComponent={
          !showFeed ? (
            <View style={styles.emptyStateContainer}>
              <Ionicons name="apps-outline" size={52} color={theme.muted} />
              <Text style={[styles.emptyStateText, { color: theme.primary }]}>Focus Workspace Active</Text>
              <Text style={[styles.emptyStateSubtext, { color: theme.secondary }]}>
                Your Home Feed is hidden in &quot;{config.activePresetId}&quot;. Customize modules anytime in Settings.
              </Text>
              <TouchableOpacity style={[styles.retryBtn, { backgroundColor: theme.primary }]} onPress={() => router.push('/settings' as Href)}>
                <Text style={[styles.retryBtnText, { color: theme.primaryForeground }]}>Customize Workspace</Text>
              </TouchableOpacity>
            </View>
          ) : loading ? (
            <SkeletonLoader count={3} />
          ) : error ? (
            <View style={styles.emptyStateContainer}>
              <Ionicons name="cloud-offline-outline" size={48} color={ZuvoTheme.muted} />
              <Text style={styles.emptyStateText}>Something went wrong</Text>
              <Text style={styles.emptyStateSubtext}>{error}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={() => fetchFeed(1)}>
                <Text style={styles.retryBtnText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.emptyStateContainer}>
              <Ionicons name="planet-outline" size={64} color={ZuvoTheme.muted} />
              <Text style={styles.emptyStateText}>Your feed is quiet</Text>
              <Text style={styles.emptyStateSubtext}>Follow creators or publish a post and it will show up here.</Text>
            </View>
          )
        }
        ListFooterComponent={
          !loading && !error && feed.length > 0 ? (
            <View style={styles.loadMoreWrap}>
              {hasMore ? (
                loadingMore ? (
                  <ActivityIndicator size="small" color={ZuvoTheme.primary} />
                ) : (
                  <TouchableOpacity style={styles.loadMoreBtn} onPress={handleLoadMore}>
                    <Text style={styles.loadMoreText}>Load More</Text>
                  </TouchableOpacity>
                )
              ) : (
                <Text style={styles.loadMoreDone}>You&apos;re all caught up.</Text>
              )}
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ZuvoTheme.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    marginBottom: 24,
  },
  welcomeText: {
    fontSize: 16,
    color: ZuvoTheme.secondary,
    fontWeight: '500',
  },
  userNameText: {
    fontSize: 28,
    color: ZuvoTheme.primary,
    fontWeight: 'bold',
  },
  notificationBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notificationBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
  },
  notificationBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 40,
  },
  featuredCard: {
    padding: 24,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: ZuvoTheme.surface,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    marginBottom: 32,
  },
  featuredTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: ZuvoTheme.primary,
    marginBottom: 8,
  },
  featuredSubtitle: {
    fontSize: 14,
    color: ZuvoTheme.secondary,
    lineHeight: 20,
    marginBottom: 20,
  },
  featuredBtn: {
    backgroundColor: ZuvoTheme.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    gap: 8,
  },
  featuredBtnText: {
    color: ZuvoTheme.primaryForeground,
    fontWeight: 'bold',
    fontSize: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: ZuvoTheme.primary,
    marginBottom: 16,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 16,
    marginBottom: 32,
  },
  gridItem: {
    width: (width - 64) / 2,
    backgroundColor: ZuvoTheme.surface,
    padding: 16,
    borderRadius: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  iconContainer: {
    width: 56,
    height: 56,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  gridText: {
    color: ZuvoTheme.accent,
    fontWeight: '600',
    fontSize: 14,
  },
  emptyStateContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 24,
    borderStyle: 'dashed',
    borderWidth: 2,
    borderColor: ZuvoTheme.borderStrong,
    gap: 8,
  },
  emptyStateText: {
    color: ZuvoTheme.primary,
    fontSize: 18,
    fontWeight: '600',
    marginTop: 8,
  },
  emptyStateSubtext: {
    color: ZuvoTheme.muted,
    fontSize: 14,
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  retryBtn: {
    marginTop: 12,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: ZuvoTheme.primary,
  },
  retryBtnText: {
    color: ZuvoTheme.primaryForeground,
    fontWeight: '600',
    fontSize: 14,
  },
  loadMoreWrap: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  loadMoreBtn: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    minWidth: 140,
    alignItems: 'center',
  },
  loadMoreText: {
    color: ZuvoTheme.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  loadMoreDone: {
    color: ZuvoTheme.muted,
    fontSize: 13,
  },
});
