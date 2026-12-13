import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewToken,
} from 'react-native';
import { Href, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import api from '../../utils/api';
import { useWorkspace } from '@/context/WorkspaceContext';
import { ModuleGuardView } from '@/components/ModuleGuardView';
import { ZuvoTheme } from '@/constants/theme';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const ITEM_HEIGHT = SCREEN_HEIGHT - 62;

interface ShortPost {
  _id: string;
  title?: string;
  content?: string;
  author?: {
    _id?: string;
    name?: string;
    username?: string;
  };
  media?: { url: string; type: string }[];
  likesCount?: number;
  commentsCount?: number;
  isLiked?: boolean;
}

function ShortCard({
  item,
  isActive,
  isFocused,
  isMuted,
  onToggleMute,
  onLike,
  onShare,
  onOpenPost,
  onOpenProfile,
}: {
  item: ShortPost;
  isActive: boolean;
  isFocused: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  onLike: (id: string) => void;
  onShare: (item: ShortPost) => void;
  onOpenPost: (id: string) => void;
  onOpenProfile: (username?: string) => void;
}) {
  const [paused, setPaused] = useState(false);
  const videoUrl = item.media?.find((m) => m.type === 'video')?.url || item.media?.[0]?.url || '';
  const player = useVideoPlayer(videoUrl, (p) => {
    p.loop = true;
    p.muted = isMuted;
  });

  useEffect(() => {
    if (!videoUrl) return;
    player.muted = isMuted;
  }, [isMuted, player, videoUrl]);

  useEffect(() => {
    if (!videoUrl) return;
    if (isActive && isFocused && !paused) {
      player.play();
    } else {
      player.pause();
    }
  }, [isActive, isFocused, paused, player, videoUrl]);

  useEffect(() => {
    if (!isActive) {
      setPaused(false);
    }
  }, [isActive]);

  return (
    <View style={[styles.shortItem, { height: ITEM_HEIGHT }]}>
      {videoUrl ? (
        <TouchableOpacity activeOpacity={1} style={StyleSheet.absoluteFill} onPress={() => setPaused((v) => !v)}>
          <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
          {paused && (
            <View style={{ ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.25)' }}>
              <Ionicons name="play" size={54} color="#FFFFFF" />
            </View>
          )}
        </TouchableOpacity>
      ) : (
        <View style={styles.noVideo}>
          <Ionicons name="videocam-off-outline" size={42} color={ZuvoTheme.muted} />
          <Text style={styles.noVideoText}>Video unavailable</Text>
        </View>
      )}

      <View style={styles.overlay} pointerEvents="box-none">
        <View style={styles.metaCol}>
          <TouchableOpacity onPress={() => onOpenProfile(item.author?.username)}>
            <Text style={styles.authorHandle}>
              @{item.author?.username || item.author?.name || 'creator'}
            </Text>
          </TouchableOpacity>
          {item.title ? <Text style={styles.shortTitle}>{item.title}</Text> : null}
          {item.content ? (
            <Text style={styles.shortCaption} numberOfLines={2}>
              {item.content}
            </Text>
          ) : null}
        </View>

        <View style={styles.actionsCol}>
          <TouchableOpacity style={styles.actionBtn} onPress={onToggleMute}>
            <Ionicons
              name={isMuted ? 'volume-mute-outline' : 'volume-high-outline'}
              size={26}
              color="#FFFFFF"
            />
            <Text style={styles.actionCount}>{isMuted ? 'Muted' : 'Sound'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionBtn} onPress={() => onLike(item._id)}>
            <Ionicons
              name={item.isLiked ? 'heart' : 'heart-outline'}
              size={28}
              color={item.isLiked ? ZuvoTheme.danger : '#FFFFFF'}
            />
            <Text style={styles.actionCount}>{item.likesCount || 0}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionBtn} onPress={() => onOpenPost(item._id)}>
            <Ionicons name="chatbubble-outline" size={26} color="#FFFFFF" />
            <Text style={styles.actionCount}>{item.commentsCount || 0}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.actionBtn} onPress={() => onShare(item)}>
            <Ionicons name="share-social-outline" size={26} color="#FFFFFF" />
            <Text style={styles.actionCount}>Share</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

export default function ShortsScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { isModuleEnabled } = useWorkspace();
  const shortsEnabled = isModuleEnabled('shorts');
  const [shorts, setShorts] = useState<ShortPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(false);

  const loadShorts = useCallback(async (pageNum = 1) => {
    if (!shortsEnabled) {
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    if (pageNum === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const res = await api.get(`/api/v1/blogs?page=${pageNum}&limit=5&type=video`);
      const items: ShortPost[] = res.data?.data || [];
      setShorts((prev) => (pageNum === 1 ? items : [...prev, ...items]));
      setPage(pageNum);
      setHasMore(items.length === 5);
    } catch {
      if (pageNum === 1) setShorts([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [shortsEnabled]);

  useEffect(() => {
    loadShorts(1);
  }, [loadShorts]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      if (viewableItems[0]?.index !== null && viewableItems[0]?.index !== undefined) {
        setActiveIndex(viewableItems[0].index);
      }
    }
  ).current;

  const handleLike = async (id: string) => {
    const target = shorts.find((s) => s._id === id);
    const wasLiked = Boolean(target?.isLiked);
    setShorts((prev) =>
      prev.map((s) =>
        s._id === id
          ? {
              ...s,
              isLiked: !wasLiked,
              likesCount: Math.max(0, (s.likesCount || 0) + (wasLiked ? -1 : 1)),
            }
          : s
      )
    );
    try {
      await api.post('/api/v1/interactions/like', { postId: id, action: wasLiked ? 'unlike' : 'like' });
    } catch {
      setShorts((prev) =>
        prev.map((s) =>
          s._id === id
            ? {
                ...s,
                isLiked: wasLiked,
                likesCount: Math.max(0, (s.likesCount || 0) + (wasLiked ? 1 : -1)),
              }
            : s
        )
      );
    }
  };

  const handleShare = async (item: ShortPost) => {
    try {
      let shareUrl = `https://zuvo.app/post/${item._id}`;
      try {
        const res = await api.get(`/api/v1/interactions/share/${item._id}`);
        if (res.data?.data?.shareUrl) shareUrl = res.data.data.shareUrl;
      } catch {
        // fallback URL
      }
      await Share.share({
        message: `${item.title || 'Check out this Zuvo Short'}\n${shareUrl}`,
        url: shareUrl,
      });
    } catch {
      // ignore cancel
    }
  };

  if (!shortsEnabled) {
    return <ModuleGuardView moduleId="shorts" />;
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={ZuvoTheme.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <FlatList
        data={shorts}
        keyExtractor={(item) => item._id}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        onEndReached={() => {
          if (hasMore && !loadingMore) loadShorts(page + 1);
        }}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <View style={[styles.center, { height: ITEM_HEIGHT }]}>
            <Ionicons name="play-circle-outline" size={48} color={ZuvoTheme.muted} />
            <Text style={styles.emptyTitle}>No Shorts Yet</Text>
            <Text style={styles.emptySub}>Upload a video post from Create to see Shorts here.</Text>
            <TouchableOpacity style={styles.refreshBtn} onPress={() => loadShorts(1)}>
              <Text style={styles.refreshText}>Refresh</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item, index }) => (
          <ShortCard
            item={item}
            isActive={index === activeIndex}
            isFocused={isFocused}
            isMuted={isMuted}
            onToggleMute={() => setIsMuted((m) => !m)}
            onLike={handleLike}
            onShare={handleShare}
            onOpenPost={(id) => router.push(`/post/${id}` as Href)}
            onOpenProfile={(u) => u && router.push(`/profile/${u}` as Href)}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  center: { flex: 1, backgroundColor: ZuvoTheme.background, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  shortItem: { width: '100%', position: 'relative', backgroundColor: '#000000' },
  noVideo: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  noVideoText: { color: ZuvoTheme.muted, fontSize: 14 },
  overlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 16,
  },
  metaCol: { flex: 1, gap: 6 },
  authorHandle: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  shortTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  shortCaption: { color: '#E4E4E7', fontSize: 13, lineHeight: 18 },
  actionsCol: { alignItems: 'center', gap: 18 },
  actionBtn: { alignItems: 'center', gap: 4 },
  actionCount: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  emptyTitle: { color: ZuvoTheme.primary, fontSize: 18, fontWeight: 'bold' },
  emptySub: { color: ZuvoTheme.secondary, fontSize: 14, textAlign: 'center' },
  refreshBtn: { backgroundColor: ZuvoTheme.primary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, marginTop: 8 },
  refreshText: { color: ZuvoTheme.primaryForeground, fontWeight: '700' },
});
