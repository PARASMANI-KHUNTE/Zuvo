import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Modal,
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
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useZuvoTheme } from '@/context/ThemeContext';
import { ModuleGuardView } from '@/components/ModuleGuardView';
import { ZuvoTheme } from '@/constants/theme';
import { excerpt, timeAgo } from '../../utils/format';
import { safeImageUri } from '../../utils/media';
import { SkeletonLoader } from '../../components/SkeletonLoader';

type SearchTab = 'posts' | 'users';
type ViewMode = 'pinterest' | 'instagram';

interface ExplorePin {
  _id: string;
  id: string;
  kind: 'pin' | 'reel' | 'listing';
  targetType: 'post' | 'listing';
  targetId: string;
  title?: string;
  content?: string;
  priceLabel?: string;
  locationLabel?: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  aspectRatio?: 'tall' | 'portrait' | 'square' | 'wide';
  tags?: string[];
  author?: {
    _id?: string;
    id?: string;
    name?: string;
    username?: string;
    avatar?: string;
  } | null;
  likesCount: number;
  commentsCount: number;
  isLiked?: boolean;
  isSaved?: boolean;
}

const DEFAULT_CATEGORIES = [
  { id: 'all', label: 'For You' },
  { id: 'design', label: 'Design' },
  { id: 'photography', label: 'Photo' },
  { id: 'architecture', label: 'Arch' },
  { id: 'ai', label: 'AI' },
  { id: 'art', label: '3D/Art' },
  { id: 'shorts', label: 'Reels' },
  { id: 'marketplace', label: 'Shop' },
];

const SCREEN_WIDTH = Dimensions.get('window').width;
const MASONRY_COL_WIDTH = (SCREEN_WIDTH - 32 - 10) / 2;
const IG_TILE_SIZE = (SCREEN_WIDTH - 32 - 8) / 3;

function getMasonryHeight(pin: ExplorePin, idx: number): number {
  if (pin.aspectRatio === 'tall' || pin.mediaType === 'video') return Math.round(MASONRY_COL_WIDTH * 1.48);
  if (pin.aspectRatio === 'wide') return Math.round(MASONRY_COL_WIDTH * 0.85);
  if (pin.aspectRatio === 'square') return Math.round(MASONRY_COL_WIDTH * 1.02);
  return idx % 2 === 0 ? Math.round(MASONRY_COL_WIDTH * 1.32) : Math.round(MASONRY_COL_WIDTH * 1.15);
}

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { theme } = useZuvoTheme();
  const { isModuleEnabled } = useWorkspace();
  const exploreEnabled = isModuleEnabled('explore');

  const [query, setQuery] = useState('');
  const [searchType, setSearchType] = useState<SearchTab>('posts');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('pinterest');
  const [activeCategory, setActiveCategory] = useState('all');
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [pins, setPins] = useState<ExplorePin[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [trending, setTrending] = useState<any[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<any[]>([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [followStatusMap, setFollowStatusMap] = useState<Record<string, 'following' | 'requested' | 'none'>>({});
  const [selectedPin, setSelectedPin] = useState<ExplorePin | null>(null);

  const loadDiscovery = useCallback(
    async (cat = activeCategory, pageNum = 1, append = false) => {
      if (!exploreEnabled) {
        setDiscoveryLoading(false);
        return;
      }
      if (pageNum === 1 && !append) {
        setDiscoveryLoading(true);
      } else {
        setLoadingMore(true);
      }
      try {
        const reqs: Promise<any>[] = [
          api.get(`/api/v1/search/explore?category=${encodeURIComponent(cat)}&page=${pageNum}&limit=20`),
        ];
        if (!append && pageNum === 1) {
          reqs.push(api.get('/api/v1/search/trending'), api.get('/api/v1/search/suggested-users'));
        }
        const [expRes, trendRes, usersRes] = await Promise.allSettled(reqs);
        if (expRes.status === 'fulfilled') {
          const incoming: ExplorePin[] = expRes.value.data?.data || [];
          setPins((prev) => (append ? [...prev, ...incoming] : incoming));
          setHasMore(Boolean(expRes.value.data?.hasMore));
          setPage(pageNum);
          if (Array.isArray(expRes.value.data?.categories) && expRes.value.data.categories.length > 0) {
            setCategories(expRes.value.data.categories);
          }
        }
        if (trendRes && trendRes.status === 'fulfilled') {
          setTrending(trendRes.value.data?.data || []);
        }
        if (usersRes && usersRes.status === 'fulfilled') {
          setSuggestedUsers(usersRes.value.data?.data || []);
        }
      } finally {
        setDiscoveryLoading(false);
        setLoadingMore(false);
      }
    },
    [exploreEnabled, activeCategory]
  );

  useEffect(() => {
    loadDiscovery(activeCategory, 1, false);
  }, [loadDiscovery, activeCategory]);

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

  const handleToggleSave = async (pin: ExplorePin) => {
    if (!user) return;
    const nextSaved = !pin.isSaved;
    const update = (p: ExplorePin) => (p._id === pin._id ? { ...p, isSaved: nextSaved } : p);
    setPins((prev) => prev.map(update));
    setSelectedPin((prev) => (prev && prev._id === pin._id ? { ...prev, isSaved: nextSaved } : prev));
    try {
      if (pin.targetType === 'listing') {
        await api.post(`/api/v1/marketplace/${pin.targetId}/save`);
      } else {
        await api.post('/api/v1/interactions/save', { postId: pin.targetId });
      }
    } catch {
      const revert = (p: ExplorePin) => (p._id === pin._id ? { ...p, isSaved: !nextSaved } : p);
      setPins((prev) => prev.map(revert));
      setSelectedPin((prev) => (prev && prev._id === pin._id ? { ...prev, isSaved: !nextSaved } : prev));
    }
  };

  const handleToggleLike = async (pin: ExplorePin) => {
    if (!user || pin.targetType !== 'post') return;
    const nextLiked = !pin.isLiked;
    const delta = nextLiked ? 1 : -1;
    const update = (p: ExplorePin) =>
      p._id === pin._id ? { ...p, isLiked: nextLiked, likesCount: Math.max(0, (p.likesCount || 0) + delta) } : p;
    setPins((prev) => prev.map(update));
    setSelectedPin((prev) =>
      prev && prev._id === pin._id
        ? { ...prev, isLiked: nextLiked, likesCount: Math.max(0, (prev.likesCount || 0) + delta) }
        : prev
    );
    try {
      await api.post('/api/v1/interactions/like', {
        postId: pin.targetId,
        action: nextLiked ? 'like' : 'unlike',
      });
    } catch {
      const revert = (p: ExplorePin) =>
        p._id === pin._id ? { ...p, isLiked: !nextLiked, likesCount: Math.max(0, (p.likesCount || 0) - delta) } : p;
      setPins((prev) => prev.map(revert));
      setSelectedPin((prev) =>
        prev && prev._id === pin._id
          ? { ...prev, isLiked: !nextLiked, likesCount: Math.max(0, (prev.likesCount || 0) - delta) }
          : prev
      );
    }
  };

  const openPinTarget = (pin: ExplorePin) => {
    setSelectedPin(null);
    if (pin.targetType === 'listing') {
      router.push(`/marketplace/${pin.targetId}` as Href);
    } else {
      router.push(`/post/${pin.targetId}` as Href);
    }
  };

  const { leftCol, rightCol } = useMemo(() => {
    const left: { pin: ExplorePin; height: number }[] = [];
    const right: { pin: ExplorePin; height: number }[] = [];
    let lh = 0;
    let rh = 0;
    pins.forEach((pin, idx) => {
      const h = getMasonryHeight(pin, idx);
      if (lh <= rh) {
        left.push({ pin, height: h });
        lh += h + 56;
      } else {
        right.push({ pin, height: h });
        rh += h + 56;
      }
    });
    return { leftCol: left, rightCol: right };
  }, [pins]);

  if (!exploreEnabled) {
    return <ModuleGuardView moduleId="explore" />;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />

      {/* Top Discovery Bar */}
      <View style={[styles.header, { borderColor: theme.border }]}>
        <View style={styles.headerTopRow}>
          <Text style={[styles.headerTitle, { color: theme.primary }]}>Explore</Text>
          {query.trim().length < 2 && (
            <View style={[styles.modeSwitch, { backgroundColor: theme.surfaceSubtle, borderColor: theme.border }]}>
              <TouchableOpacity
                onPress={() => setViewMode('pinterest')}
                style={[styles.modeBtn, viewMode === 'pinterest' && { backgroundColor: theme.primary }]}
              >
                <Ionicons
                  name="albums-outline"
                  size={14}
                  color={viewMode === 'pinterest' ? theme.primaryForeground : theme.secondary}
                />
                <Text style={[styles.modeText, { color: viewMode === 'pinterest' ? theme.primaryForeground : theme.secondary }]}>
                  Pins
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setViewMode('instagram')}
                style={[styles.modeBtn, viewMode === 'instagram' && { backgroundColor: theme.primary }]}
              >
                <Ionicons
                  name="grid-outline"
                  size={14}
                  color={viewMode === 'instagram' ? theme.primaryForeground : theme.secondary}
                />
                <Text style={[styles.modeText, { color: viewMode === 'instagram' ? theme.primaryForeground : theme.secondary }]}>
                  Mosaic
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={[styles.searchBar, { backgroundColor: theme.surfaceSubtle, borderColor: theme.borderStrong }]}>
          <Ionicons name="search" size={18} color={theme.muted} />
          <TextInput
            style={[styles.searchInput, { color: theme.primary }]}
            placeholder="Search pins, ideas, creators, #tags..."
            placeholderTextColor={theme.muted}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={theme.secondary} />
            </TouchableOpacity>
          )}
        </View>

        {query.trim().length >= 2 ? (
          <View style={styles.tabRow}>
            {(['posts', 'users'] as SearchTab[]).map((tab) => (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.tabPill,
                  { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
                  searchType === tab && { backgroundColor: theme.primary, borderColor: theme.primary },
                ]}
                onPress={() => setSearchType(tab)}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: theme.secondary },
                    searchType === tab && { color: theme.primaryForeground },
                  ]}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catScroll}>
            {categories.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  onPress={() => setActiveCategory(cat.id)}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: active ? theme.primaryForeground : theme.secondary,
                    }}
                  >
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={discoveryLoading && !query}
            onRefresh={() => loadDiscovery(activeCategory, 1, false)}
            tintColor={theme.primary}
          />
        }
      >
        {query.trim().length >= 2 ? (
          loading ? (
            <SkeletonLoader count={3} />
          ) : searchError ? (
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyText, { color: theme.secondary }]}>{searchError}</Text>
            </View>
          ) : results.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyText, { color: theme.secondary }]}>
                No {searchType} found for &ldquo;{query.trim()}&rdquo;.
              </Text>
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
                    style={[styles.userRow, { backgroundColor: theme.surface, borderColor: theme.border }]}
                    onPress={() => item.username && router.push(`/profile/${item.username}` as Href)}
                  >
                    <View style={styles.avatar}>
                      {avatarUri ? (
                        <Image source={{ uri: avatarUri }} style={{ width: 42, height: 42, borderRadius: 21 }} />
                      ) : (
                        <Text style={[styles.avatarText, { color: theme.primary }]}>
                          {(item.name || item.username || 'Z').charAt(0).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.userName, { color: theme.primary }]}>{item.name || item.username}</Text>
                      {item.username ? <Text style={[styles.userHandle, { color: theme.secondary }]}>@{item.username}</Text> : null}
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.followBtn,
                        { backgroundColor: isActive ? theme.surfaceSubtle : theme.primary, borderColor: theme.borderStrong, borderWidth: isActive ? 1 : 0 },
                      ]}
                      onPress={() => handleFollow(uid)}
                    >
                      <Text style={{ fontWeight: '700', fontSize: 12, color: isActive ? theme.primary : theme.primaryForeground }}>
                        {status === 'following' ? 'Following' : status === 'requested' ? 'Requested' : 'Follow'}
                      </Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              }

              return (
                <TouchableOpacity
                  key={item._id || idx}
                  style={[styles.postCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
                  onPress={() => router.push(`/post/${item._id}` as Href)}
                >
                  {item.title ? <Text style={[styles.postTitle, { color: theme.primary }]}>{item.title}</Text> : null}
                  {item.content ? <Text style={[styles.postBody, { color: theme.secondary }]}>{excerpt(item.content, 130)}</Text> : null}
                  <Text style={[styles.postMeta, { color: theme.muted }]}>
                    {item.author?.name || item.author?.username || 'Author'} · {timeAgo(item.createdAt)}
                  </Text>
                </TouchableOpacity>
              );
            })
          )
        ) : (
          <>
            {/* Trending #Hashtags Strip */}
            {trending.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trendStrip}>
                {trending.map((t, idx) => {
                  const label = typeof t === 'string' ? t : t.tag || t.topic || t._id || t.title;
                  return (
                    <TouchableOpacity
                      key={label || idx}
                      style={[styles.trendingChip, { backgroundColor: theme.surface, borderColor: theme.borderStrong }]}
                      onPress={() => {
                        setSearchType('posts');
                        setQuery(String(label));
                      }}
                    >
                      <Text style={[styles.trendingText, { color: theme.primary }]}>#{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {/* Horizontal Suggested Creators Strip */}
            {suggestedUsers.length > 0 && (
              <View style={{ marginBottom: 18 }}>
                <Text style={[styles.sectionTitle, { color: theme.primary }]}>Creators to Discover</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {suggestedUsers.map((u, idx) => {
                    const uid = u._id || u.id;
                    const status = followStatusMap[uid] ?? u.followStatus ?? (u.isFollowing ? 'following' : 'none');
                    const isActive = status === 'following' || status === 'requested';
                    const avatarUri = safeImageUri(u.avatar);
                    return (
                      <TouchableOpacity
                        key={uid || idx}
                        style={[styles.creatorCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
                        onPress={() => u.username && router.push(`/profile/${u.username}` as Href)}
                      >
                        <View style={styles.creatorRing}>
                          {avatarUri ? (
                            <Image source={{ uri: avatarUri }} style={{ width: 46, height: 46, borderRadius: 23 }} />
                          ) : (
                            <Text style={[styles.avatarText, { color: theme.primary }]}>
                              {(u.name || u.username || 'Z').charAt(0).toUpperCase()}
                            </Text>
                          )}
                        </View>
                        <Text style={[styles.creatorName, { color: theme.primary }]} numberOfLines={1}>
                          {u.name || u.username}
                        </Text>
                        <Text style={{ fontSize: 11, color: theme.secondary }} numberOfLines={1}>
                          @{u.username}
                        </Text>
                        <TouchableOpacity
                          style={[
                            styles.creatorFollowBtn,
                            { backgroundColor: isActive ? theme.surfaceSubtle : theme.primary, borderColor: theme.borderStrong, borderWidth: isActive ? 1 : 0 },
                          ]}
                          onPress={() => handleFollow(uid)}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: isActive ? theme.primary : theme.primaryForeground }}>
                            {status === 'following' ? 'Following' : 'Follow'}
                          </Text>
                        </TouchableOpacity>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* Pinterest Masonry or Instagram Mosaic Grid */}
            {discoveryLoading ? (
              <SkeletonLoader count={4} />
            ) : pins.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={[styles.emptyText, { color: theme.secondary }]}>No visual pins in this category yet.</Text>
              </View>
            ) : viewMode === 'pinterest' ? (
              <View style={styles.masonryRow}>
                {[leftCol, rightCol].map((column, colIdx) => (
                  <View key={colIdx} style={styles.masonryCol}>
                    {column.map(({ pin, height }) => {
                      const imgUri = safeImageUri(pin.mediaUrl);
                      return (
                        <TouchableOpacity
                          key={pin._id}
                          activeOpacity={0.88}
                          style={styles.pinWrap}
                          onPress={() => setSelectedPin(pin)}
                        >
                          <View style={[styles.pinMediaBox, { height, borderColor: theme.border }]}>
                            {imgUri ? (
                              <Image source={{ uri: imgUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                            ) : null}
                            {pin.mediaType === 'video' && (
                              <View style={styles.reelBadge}>
                                <Ionicons name="play" size={11} color="#fff" />
                                <Text style={styles.badgeText}>Reel</Text>
                              </View>
                            )}
                            {pin.targetType === 'listing' && (
                              <View style={styles.shopBadge}>
                                <Text style={styles.shopBadgeText}>{pin.priceLabel}</Text>
                              </View>
                            )}
                            <TouchableOpacity
                              onPress={() => handleToggleSave(pin)}
                              style={[
                                styles.pinSaveBtn,
                                { backgroundColor: pin.isSaved ? 'rgba(24,24,27,0.9)' : '#E11D48' },
                              ]}
                            >
                              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>
                                {pin.isSaved ? 'Saved' : 'Save'}
                              </Text>
                            </TouchableOpacity>
                          </View>
                          {pin.title || pin.content ? (
                            <Text style={[styles.pinTitle, { color: theme.primary }]} numberOfLines={2}>
                              {pin.title || pin.content}
                            </Text>
                          ) : null}
                          {pin.author ? (
                            <Text style={[styles.pinAuthor, { color: theme.secondary }]} numberOfLines={1}>
                              @{pin.author.username || pin.author.name}
                            </Text>
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.igGrid}>
                {pins.map((pin) => {
                  const imgUri = safeImageUri(pin.mediaUrl);
                  return (
                    <TouchableOpacity
                      key={pin._id}
                      activeOpacity={0.85}
                      style={[styles.igTile, { borderColor: theme.border }]}
                      onPress={() => setSelectedPin(pin)}
                    >
                      {imgUri ? (
                        <Image source={{ uri: imgUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      ) : null}
                      {pin.mediaType === 'video' && (
                        <View style={styles.igVideoIcon}>
                          <Ionicons name="play" size={12} color="#fff" />
                        </View>
                      )}
                      {pin.targetType === 'listing' && (
                        <View style={styles.igShopBadge}>
                          <Ionicons name="bag-handle" size={11} color="#000" />
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {hasMore && !discoveryLoading && (
              <TouchableOpacity
                disabled={loadingMore}
                onPress={() => loadDiscovery(activeCategory, page + 1, true)}
                style={[styles.loadMoreBtn, { backgroundColor: theme.surfaceSubtle, borderColor: theme.borderStrong }]}
              >
                {loadingMore ? <ActivityIndicator size="small" color={theme.primary} /> : null}
                <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                  {loadingMore ? 'Loading...' : 'Load More'}
                </Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>

      {/* Quick Pin Preview Modal */}
      <Modal visible={Boolean(selectedPin)} transparent animationType="fade" onRequestClose={() => setSelectedPin(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.borderStrong }]}>
            {selectedPin && (
              <>
                <View style={styles.modalHeader}>
                  <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 14 }} numberOfLines={1}>
                    {selectedPin.author?.name || selectedPin.author?.username || 'Discover Pin'}
                  </Text>
                  <TouchableOpacity onPress={() => setSelectedPin(null)}>
                    <Ionicons name="close" size={22} color={theme.primary} />
                  </TouchableOpacity>
                </View>

                {safeImageUri(selectedPin.mediaUrl) ? (
                  <Image
                    source={{ uri: safeImageUri(selectedPin.mediaUrl)! }}
                    style={styles.modalImage}
                    resizeMode="cover"
                  />
                ) : null}

                <View style={{ padding: 14, gap: 10 }}>
                  {selectedPin.priceLabel ? (
                    <Text style={{ color: '#FBBF24', fontSize: 13, fontWeight: '700' }}>
                      {selectedPin.priceLabel} · {selectedPin.locationLabel}
                    </Text>
                  ) : null}
                  {selectedPin.title ? (
                    <Text style={{ color: theme.primary, fontSize: 16, fontWeight: '700' }}>{selectedPin.title}</Text>
                  ) : null}
                  {selectedPin.content ? (
                    <Text style={{ color: theme.secondary, fontSize: 13, lineHeight: 19 }} numberOfLines={4}>
                      {selectedPin.content}
                    </Text>
                  ) : null}

                  <View style={styles.modalActions}>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      {selectedPin.targetType === 'post' && (
                        <TouchableOpacity
                          onPress={() => handleToggleLike(selectedPin)}
                          style={[styles.iconActionBtn, { backgroundColor: theme.surfaceSubtle }]}
                        >
                          <Ionicons
                            name={selectedPin.isLiked ? 'heart' : 'heart-outline'}
                            size={18}
                            color={selectedPin.isLiked ? '#F43F5E' : theme.primary}
                          />
                          <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '600' }}>
                            {selectedPin.likesCount}
                          </Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        onPress={() => handleToggleSave(selectedPin)}
                        style={[styles.iconActionBtn, { backgroundColor: selectedPin.isSaved ? theme.primary : theme.surfaceSubtle }]}
                      >
                        <Ionicons
                          name={selectedPin.isSaved ? 'bookmark' : 'bookmark-outline'}
                          size={16}
                          color={selectedPin.isSaved ? theme.primaryForeground : theme.primary}
                        />
                        <Text style={{ color: selectedPin.isSaved ? theme.primaryForeground : theme.primary, fontSize: 12, fontWeight: '700' }}>
                          {selectedPin.isSaved ? 'Saved' : 'Save'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                      onPress={() => openPinTarget(selectedPin)}
                      style={[styles.openBtn, { backgroundColor: theme.primary }]}
                    >
                      <Text style={{ color: theme.primaryForeground, fontSize: 12, fontWeight: '700' }}>
                        {selectedPin.targetType === 'listing' ? 'View Listing' : 'Open Post'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, gap: 10 },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { fontSize: 24, fontWeight: 'bold' },
  modeSwitch: { flexDirection: 'row', borderRadius: 20, borderWidth: 1, padding: 3, gap: 2 },
  modeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 16 },
  modeText: { fontSize: 11, fontWeight: '700' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 44,
    gap: 10,
  },
  searchInput: { flex: 1, fontSize: 14 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabPill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderWidth: 1 },
  tabText: { fontSize: 13, fontWeight: '600' },
  catScroll: { gap: 8, paddingVertical: 2 },
  catChip: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 18, borderWidth: 1 },
  content: { padding: 16, paddingBottom: 40 },
  trendStrip: { gap: 8, marginBottom: 16 },
  trendingChip: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18 },
  trendingText: { fontSize: 12, fontWeight: '600' },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  creatorCard: { width: 138, borderWidth: 1, borderRadius: 16, padding: 12, alignItems: 'center', gap: 5 },
  creatorRing: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: '#F43F5E', alignItems: 'center', justifyContent: 'center' },
  creatorName: { fontSize: 13, fontWeight: '700' },
  creatorFollowBtn: { width: '100%', paddingVertical: 6, borderRadius: 14, alignItems: 'center', marginTop: 4 },
  masonryRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  masonryCol: { flex: 1, gap: 14 },
  pinWrap: { gap: 5 },
  pinMediaBox: { width: '100%', borderRadius: 16, overflow: 'hidden', borderWidth: 1, backgroundColor: '#18181B' },
  reelBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: 'rgba(0,0,0,0.68)', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 3 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  shopBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: '#F59E0B', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 12 },
  shopBadgeText: { color: '#000', fontSize: 10, fontWeight: '800' },
  pinSaveBtn: { position: 'absolute', top: 8, right: 8, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 14 },
  pinTitle: { fontSize: 12, fontWeight: '600', lineHeight: 16, paddingHorizontal: 2 },
  pinAuthor: { fontSize: 11, paddingHorizontal: 2 },
  igGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  igTile: { width: IG_TILE_SIZE, height: IG_TILE_SIZE, borderRadius: 8, overflow: 'hidden', borderWidth: 1, backgroundColor: '#18181B' },
  igVideoIcon: { position: 'absolute', top: 6, right: 6, backgroundColor: 'rgba(0,0,0,0.65)', padding: 5, borderRadius: 12 },
  igShopBadge: { position: 'absolute', top: 6, left: 6, backgroundColor: '#F59E0B', padding: 4, borderRadius: 10 },
  loadMoreBtn: { marginTop: 18, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, borderWidth: 1 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12, marginBottom: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: ZuvoTheme.surfaceElevated, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontWeight: 'bold', fontSize: 16 },
  userName: { fontWeight: '600', fontSize: 15 },
  userHandle: { fontSize: 13 },
  followBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  postCard: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 12 },
  postTitle: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  postBody: { fontSize: 13, lineHeight: 19, marginBottom: 6 },
  postMeta: { fontSize: 12 },
  emptyBox: { padding: 32, alignItems: 'center' },
  emptyText: { fontSize: 14 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', padding: 18 },
  modalCard: { borderRadius: 22, borderWidth: 1, overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 },
  modalImage: { width: '100%', height: 300, backgroundColor: '#09090B' },
  modalActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  iconActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18 },
  openBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18 },
});
