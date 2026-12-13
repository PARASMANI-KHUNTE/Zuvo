import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Href, useRouter } from 'expo-router';
import { excerpt, timeAgo } from '../utils/format';
import { ZuvoTheme } from '@/constants/theme';
import { safeImageUri } from '../utils/media';
import api from '../utils/api';

export interface FeedPostItem {
  _id: string;
  postType?: 'article' | 'micro' | 'thread' | 'poll' | 'repost';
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
  poll?: {
    question?: string;
    options: { id: string; text: string; votesCount: number }[];
    totalVotes: number;
    expiresAt?: string;
  };
  viewerPollVote?: string | null;
  quotedPost?: any;
  repostOfPost?: any;
  threadRootId?: string | null;
  threadOrder?: number;
  likesCount?: number;
  commentsCount?: number;
  repostsCount?: number;
  createdAt?: string;
}

export const FeedPostCard = React.memo(function FeedPostCard({ item }: { item: FeedPostItem }) {
  const router = useRouter();
  const image = item.media?.find((m) => m?.type === 'image' && m?.url);
  const authorName = item.author?.name || item.author?.username || 'Zuvo user';
  const [poll, setPoll] = useState(item.poll);
  const [votedOption, setVotedOption] = useState<string | null>(item.viewerPollVote || null);
  const [repostsCount, setRepostsCount] = useState(item.repostsCount || 0);

  const handleVote = async (optionId: string) => {
    if (votedOption) return;
    try {
      const res = await api.post(`/api/v1/blogs/${item._id}/vote`, { optionId });
      if (res.data?.data?.poll) setPoll(res.data.data.poll);
      setVotedOption(res.data?.data?.viewerPollVote || optionId);
    } catch {
      // ignore duplicate or expired
    }
  };

  const handleQuickRepost = async () => {
    try {
      await api.post(`/api/v1/blogs/${item._id}/repost`, {});
      setRepostsCount((c) => c + 1);
    } catch {
      // ignore error
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={styles.postCard}
      onPress={() => router.push(`/post/${item.slug || item._id}` as Href)}
    >
      {(item.repostOfPost || item.postType === 'thread' || item.threadRootId) ? (
        <Text style={{ color: ZuvoTheme.accent, fontSize: 11, fontWeight: '600', marginBottom: 6 }}>
          {item.repostOfPost ? `Reposted by ${authorName}` : `Thread · Part ${(item.threadOrder || 0) + 1}`}
        </Text>
      ) : null}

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

      {poll?.options?.length ? (
        <View style={{ gap: 6, marginBottom: 10 }}>
          {poll.options.map((opt) => {
            const total = Math.max(0, poll.totalVotes || 0);
            const pct = total > 0 ? Math.round((opt.votesCount / total) * 100) : 0;
            const isMine = votedOption === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                disabled={Boolean(votedOption)}
                onPress={() => handleVote(opt.id)}
                style={{
                  borderWidth: 1,
                  borderColor: isMine ? ZuvoTheme.success : ZuvoTheme.borderStrong,
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  backgroundColor: isMine ? 'rgba(16,185,129,0.12)' : ZuvoTheme.surfaceElevated,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                }}
              >
                <Text style={{ color: ZuvoTheme.primary, fontSize: 13, fontWeight: isMine ? '700' : '500' }}>{opt.text}</Text>
                {votedOption ? <Text style={{ color: ZuvoTheme.secondary, fontSize: 12 }}>{pct}%</Text> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {(item.quotedPost || item.repostOfPost) ? (() => {
        const ref = item.quotedPost || item.repostOfPost;
        return (
          <View style={{ padding: 10, borderRadius: 12, borderWidth: 1, borderColor: ZuvoTheme.borderStrong, backgroundColor: ZuvoTheme.surfaceElevated, marginBottom: 10 }}>
            <Text style={{ color: ZuvoTheme.primary, fontSize: 12, fontWeight: '700' }}>@{ref.author?.username || 'creator'}</Text>
            {ref.content ? <Text numberOfLines={2} style={{ color: ZuvoTheme.secondary, fontSize: 12, marginTop: 2 }}>{ref.content}</Text> : null}
          </View>
        );
      })() : null}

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
        <TouchableOpacity style={styles.postStat} onPress={handleQuickRepost}>
          <Ionicons name="repeat-outline" size={15} color={ZuvoTheme.secondary} />
          <Text style={styles.postStatText}>{repostsCount}</Text>
        </TouchableOpacity>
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
