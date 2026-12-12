import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Href, useRouter } from 'expo-router';
import { excerpt, timeAgo } from '../utils/format';
import { ZuvoTheme } from '@/constants/theme';
import { safeImageUri } from '../utils/media';

export interface FeedPostItem {
  _id: string;
  title?: string;
  content?: string;
  slug?: string;
  tags?: string[];
  media?: { url?: string; type?: string }[];
  author?: {
    id?: string;
    _id?: string;
    name?: string;
    username?: string;
    avatar?: string | null;
  };
  likesCount?: number;
  commentsCount?: number;
  createdAt?: string;
}

export const FeedPostCard = React.memo(function FeedPostCard({ item }: { item: FeedPostItem }) {
  const router = useRouter();
  const image = item.media?.find((m) => m?.type === 'image' && m?.url);
  const authorName = item.author?.name || item.author?.username || 'Zuvo user';

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={styles.postCard}
      onPress={() => router.push(`/post/${item.slug || item._id}` as Href)}
    >
      <View style={styles.postHeader}>
        <View style={styles.postAvatar}>
          {safeImageUri(item.author?.avatar) ? (
            <Image source={{ uri: safeImageUri(item.author?.avatar)! }} style={styles.postAvatarImage} />
          ) : (
            <Text style={styles.postAvatarText}>{authorName.charAt(0).toUpperCase()}</Text>
          )}
        </View>
        <View style={styles.postHeaderMeta}>
          <Text style={styles.postAuthor}>{authorName}</Text>
          <Text style={styles.postTime}>{timeAgo(item.createdAt)}</Text>
        </View>
      </View>

      {item.title ? <Text style={styles.postTitle}>{item.title}</Text> : null}
      {item.content ? <Text style={styles.postContent}>{excerpt(item.content)}</Text> : null}

      {image?.url ? <Image source={{ uri: image.url }} style={styles.postImage} resizeMode="cover" /> : null}

      {item.tags && item.tags.length > 0 ? (
        <View style={styles.tagRow}>
          {item.tags.slice(0, 3).map((tag, i) => (
            <Text key={`${tag}-${i}`} style={styles.tagText}>#{tag}</Text>
          ))}
        </View>
      ) : null}

      <View style={styles.postStats}>
        <View style={styles.postStat}>
          <Ionicons name="heart-outline" size={15} color={ZuvoTheme.secondary} />
          <Text style={styles.postStatText}>{item.likesCount || 0}</Text>
        </View>
        <View style={styles.postStat}>
          <Ionicons name="chatbubble-outline" size={14} color={ZuvoTheme.secondary} />
          <Text style={styles.postStatText}>{item.commentsCount || 0}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  postCard: {
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    marginBottom: 14,
  },
  postHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  postAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ZuvoTheme.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  postAvatarImage: { width: '100%', height: '100%' },
  postAvatarText: { color: ZuvoTheme.primary, fontWeight: '700', fontSize: 14 },
  postHeaderMeta: { flex: 1 },
  postAuthor: { color: ZuvoTheme.primary, fontWeight: '600', fontSize: 14 },
  postTime: { color: ZuvoTheme.muted, fontSize: 12 },
  postTitle: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: '700', marginBottom: 6 },
  postContent: { color: ZuvoTheme.secondary, fontSize: 14, lineHeight: 20, marginBottom: 10 },
  postImage: { width: '100%', height: 190, borderRadius: 14, marginBottom: 10 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  tagText: { color: ZuvoTheme.accent, fontSize: 12, fontWeight: '500' },
  postStats: { flexDirection: 'row', gap: 18, paddingTop: 6, borderTopWidth: 1, borderColor: ZuvoTheme.border },
  postStat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  postStatText: { color: ZuvoTheme.secondary, fontSize: 12 },
});
