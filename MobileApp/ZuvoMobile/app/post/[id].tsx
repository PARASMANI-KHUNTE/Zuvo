import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { timeAgo } from '../../utils/format';
import Markdown from '../../components/markdown';

interface PostAuthor {
  id?: string;
  _id?: string;
  name?: string;
  username?: string;
  avatar?: string | null;
}

interface PostMedia {
  url?: string;
  type?: string;
}

interface Post {
  _id: string;
  title?: string;
  slug?: string;
  content?: string;
  tags?: string[];
  media?: PostMedia[];
  author?: PostAuthor;
  likesCount?: number;
  commentsCount?: number;
  createdAt?: string;
}

export default function PostDetailScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const postId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPost = useCallback(async () => {
    if (!postId) {
      setError('This post could not be found.');
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await api.get(`/api/v1/blogs/${encodeURIComponent(postId)}`);
      const data = res.data?.data;
      if (!data) {
        throw new Error('Post not found');
      }
      setPost(data);
      setError(null);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load this post.');
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    fetchPost();
  }, [fetchPost]);

  const authorName = post?.author?.name || post?.author?.username || 'Zuvo user';
  const images = (post?.media || []).filter((item) => item?.type === 'image' && item?.url);
  const authorId = post?.author?._id || post?.author?.id;
  const isAuthor = Boolean(user?.id && authorId && user.id === authorId);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color="#F8FAFC" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Post</Text>
        {isAuthor && post?._id ? (
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => router.push(`/post/edit/${post._id}` as Href)}>
            <Ionicons name="create-outline" size={20} color="#F8FAFC" />
          </TouchableOpacity>
        ) : (
          <View style={styles.headerBtn} />
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#3B82F6" />
          <Text style={styles.stateText}>Loading post...</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={48} color="#334155" />
          <Text style={styles.stateTitle}>Something went wrong</Text>
          <Text style={styles.stateText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={fetchPost}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : post ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
        >
          <View style={styles.authorRow}>
            <View style={styles.avatar}>
              {post.author?.avatar ? (
                <Image source={{ uri: post.author.avatar }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarText}>{authorName.charAt(0).toUpperCase()}</Text>
              )}
            </View>
            <View style={styles.authorMeta}>
              <Text style={styles.authorName}>{authorName}</Text>
              <Text style={styles.postTime}>{timeAgo(post.createdAt)}</Text>
            </View>
          </View>

          {post.title ? <Text style={styles.title}>{post.title}</Text> : null}

          {post.tags && post.tags.length > 0 ? (
            <View style={styles.tagRow}>
              {post.tags.map((tag, index) => (
                <Text key={`${tag}-${index}`} style={styles.tagText}>#{tag}</Text>
              ))}
            </View>
          ) : null}

          {images.map((media, index) => (
            <Image
              key={`${media.url}-${index}`}
              source={{ uri: media.url as string }}
              style={styles.image}
              resizeMode="cover"
            />
          ))}

          <Markdown content={post.content} />

          <View style={styles.stats}>
            <View style={styles.stat}>
              <Ionicons name="heart-outline" size={18} color="#94A3B8" />
              <Text style={styles.statText}>{post.likesCount || 0} likes</Text>
            </View>
            <View style={styles.stat}>
              <Ionicons name="chatbubble-outline" size={17} color="#94A3B8" />
              <Text style={styles.statText}>{post.commentsCount || 0} comments</Text>
            </View>
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 12,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
  },
  content: {
    padding: 24,
    paddingBottom: 48,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 18,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#334155',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 44,
    height: 44,
  },
  avatarText: {
    color: '#E2E8F0',
    fontWeight: 'bold',
    fontSize: 18,
  },
  authorMeta: {
    flex: 1,
  },
  authorName: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '600',
  },
  postTime: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 2,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 28,
    lineHeight: 35,
    fontWeight: '800',
    marginBottom: 12,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 18,
  },
  tagText: {
    color: '#60A5FA',
    fontSize: 13,
    fontWeight: '500',
  },
  image: {
    width: '100%',
    height: 220,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    marginBottom: 18,
  },
  stats: {
    flexDirection: 'row',
    gap: 22,
    marginTop: 28,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 32,
  },
  stateTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '600',
  },
  stateText: {
    color: '#94A3B8',
    fontSize: 14,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#3B82F6',
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
});
