import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Href, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ZuvoTheme } from '@/constants/theme';
import { timeAgo } from '../../utils/format';
import { trackBehaviourEvent } from '../../utils/behaviour';
import { safeImageUri } from '../../utils/media';
import Markdown from '../../components/markdown';
import { ReportModal } from '../../components/ReportModal';
import { SkeletonLoader } from '../../components/SkeletonLoader';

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
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const postId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaAnswer, setQaAnswer] = useState<string | null>(null);
  const [qaLoading, setQaLoading] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [saved, setSaved] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [relatedPosts, setRelatedPosts] = useState<any[]>([]);
  const [isMutedAuthor, setIsMutedAuthor] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ type: 'post' | 'comment' | 'user'; id: string } | null>(null);

  const handleSummarize = async () => {
    if (!post?._id || aiLoading) return;
    setAiLoading(true);
    try {
      const res = await api.post(`/api/v1/blogs/${post._id}/ai/summarize`);
      setAiSummary(res.data?.data?.summary || 'No summary available.');
    } catch {
      setAiSummary('Summary unavailable right now.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAskAi = async () => {
    if (!post?._id || !qaQuestion.trim() || qaLoading) return;
    setQaLoading(true);
    try {
      const res = await api.post(`/api/v1/blogs/${post._id}/ai/qa`, { question: qaQuestion.trim() });
      setQaAnswer(res.data?.data?.answer || 'No answer found.');
    } catch {
      setQaAnswer('AI Q&A is unavailable right now.');
    } finally {
      setQaLoading(false);
    }
  };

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
      setLikesCount(data.likesCount || 0);
      setLiked(Boolean(data.isLiked));
      setSaved(Boolean(data.isSaved));
      setError(null);
      trackBehaviourEvent('post_impression', data._id, data.tags || []);
      Promise.allSettled([
        api.get(`/api/v1/interactions/comments/${data._id}`).then(r => setComments(r.data?.data || [])),
        api.get(`/api/v1/search/related/${data._id}?limit=4`).then(r => setRelatedPosts(Array.isArray(r.data?.data) ? r.data.data : [])),
      ]);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load this post.');
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useFocusEffect(
    useCallback(() => {
      fetchPost();
    }, [fetchPost])
  );

  useEffect(() => {
    if (!post?._id) return;
    const postTags = post.tags || [];
    const postIdentifier = post._id;
    const started = Date.now();
    return () => {
      const dwellMs = Date.now() - started;
      if (dwellMs >= 2000) {
        trackBehaviourEvent('post_read_heartbeat', postIdentifier, postTags, dwellMs);
      }
    };
  }, [post?._id, post?.tags]);

  const authorName = post?.author?.name || post?.author?.username || 'Zuvo user';
  const mediaItems = (post?.media || []).filter((item) => Boolean(item?.url));
  const authorId = post?.author?._id || post?.author?.id;
  const isAuthor = Boolean(user?.id && authorId && user.id === authorId);

  const handleDeletePost = () => {
    if (!post?._id) return;
    Alert.alert('Delete Post', 'This action cannot be undone. Delete this post?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/api/v1/blogs/${post._id}`);
            router.back();
          } catch {
            Alert.alert('Error', 'Could not delete post.');
          }
        },
      },
    ]);
  };

  const handleMuteAuthor = async () => {
    if (!authorId) return;
    try {
      const res = await api.post('/api/v1/interactions/mute', { userId: authorId });
      const muted = Boolean(res.data?.muted);
      setIsMutedAuthor(muted);
      Alert.alert('Updated', muted ? 'Author muted.' : 'Author unmuted.');
    } catch {
      Alert.alert('Error', 'Could not update mute state.');
    }
  };

  const handleBlockAuthor = async () => {
    if (!authorId) return;
    try {
      await api.post('/api/v1/interactions/block', { userId: authorId });
      Alert.alert('Blocked', 'You will no longer see posts from this user.');
      router.back();
    } catch {
      Alert.alert('Error', 'Could not block user.');
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 24) }]}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={ZuvoTheme.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Post</Text>
        {isAuthor && post?._id ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              style={styles.headerBtn}
              onPress={async () => {
                try {
                  const res = await api.get(`/api/v1/blogs/${post._id}/insights`);
                  const d = res.data?.data;
                  if (d) {
                    Alert.alert(
                      'Post Insights',
                      `Impressions: ${d.impressions}\nLikes: ${d.likesCount} · Comments: ${d.commentsCount}\nReposts: ${d.repostsCount} · Saves: ${d.savesCount}\nAvg Read: ${d.avgReadSeconds}s · Engagement: ${d.engagementRate}%`
                    );
                  }
                } catch {
                  showToast('Insights unavailable right now.', 'error');
                }
              }}>
              <Ionicons name="bar-chart-outline" size={20} color={ZuvoTheme.success} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerBtn}
              onPress={() => router.push(`/post/edit/${post._id}` as Href)}>
              <Ionicons name="create-outline" size={20} color={ZuvoTheme.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerBtn}
              onPress={handleDeletePost}>
              <Ionicons name="trash-outline" size={20} color={ZuvoTheme.danger} />
            </TouchableOpacity>
          </View>
        ) : post?._id ? (
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => {
              Alert.alert('Safety & Options', authorName, [
                { text: 'Cancel', style: 'cancel' },
                { text: isMutedAuthor ? 'Unmute Author' : 'Mute Author', onPress: handleMuteAuthor },
                { text: 'Report Post', style: 'destructive', onPress: () => setReportTarget({ type: 'post', id: post._id }) },
                { text: 'Block Author', style: 'destructive', onPress: handleBlockAuthor },
              ]);
            }}>
            <Ionicons name="ellipsis-horizontal" size={20} color={ZuvoTheme.primary} />
          </TouchableOpacity>
        ) : (
          <View style={styles.headerBtn} />
        )}
      </View>

      {loading ? (
        <View style={styles.content}>
          <SkeletonLoader count={3} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={48} color={ZuvoTheme.muted} />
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
          <TouchableOpacity
            style={styles.authorRow}
            activeOpacity={0.75}
            onPress={() => post.author?.username && router.push(`/profile/${post.author.username}` as Href)}
          >
            <View style={styles.avatar}>
              {safeImageUri(post.author?.avatar) ? (
                <Image source={{ uri: safeImageUri(post.author?.avatar)! }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarText}>{authorName.charAt(0).toUpperCase()}</Text>
              )}
            </View>
            <View style={styles.authorMeta}>
              <Text style={styles.authorName}>{authorName}</Text>
              <Text style={styles.postTime}>{timeAgo(post.createdAt)}</Text>
            </View>
          </TouchableOpacity>

          {post.title ? <Text style={styles.title}>{post.title}</Text> : null}

          {post.tags && post.tags.length > 0 ? (
            <View style={styles.tagRow}>
              {post.tags.map((tag, index) => (
                <Text key={`${tag}-${index}`} style={styles.tagText}>#{tag}</Text>
              ))}
            </View>
          ) : null}

          {mediaItems.map((media, index) => {
            if (!media.url) return null;
            if (media.type === 'video') {
              return <VideoMediaCard key={`${media.url}-${index}`} url={media.url} />;
            }
            if (media.type === 'audio' || media.type === 'document') {
              return (
                <TouchableOpacity
                  key={`${media.url}-${index}`}
                  onPress={() => Linking.openURL(media.url!).catch(() => Alert.alert('Error', 'Cannot open attachment URL.'))}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: ZuvoTheme.surfaceSubtle,
                    marginBottom: 14,
                    borderWidth: 1,
                    borderColor: ZuvoTheme.border,
                  }}
                >
                  <Ionicons name={media.type === 'audio' ? 'musical-notes-outline' : 'document-text-outline'} size={22} color={ZuvoTheme.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: ZuvoTheme.primary, fontSize: 13, fontWeight: '600' }}>
                      {media.type === 'audio' ? 'Audio Attachment' : 'Document Attachment'}
                    </Text>
                    <Text style={{ color: ZuvoTheme.secondary, fontSize: 11 }} numberOfLines={1}>Tap to open</Text>
                  </View>
                  <Ionicons name="open-outline" size={18} color={ZuvoTheme.secondary} />
                </TouchableOpacity>
              );
            }
            return (
              <Image
                key={`${media.url}-${index}`}
                source={{ uri: media.url }}
                style={styles.image}
                resizeMode="cover"
              />
            );
          })}

          <Markdown content={post.content} />

          <View style={styles.aiBox}>
            <View style={styles.aiHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="sparkles" size={16} color="#FFFFFF" />
                <Text style={styles.aiTitle}>AI Companion</Text>
              </View>
              <TouchableOpacity style={styles.aiBtn} onPress={handleSummarize} disabled={aiLoading}>
                <Text style={styles.aiBtnText}>{aiLoading ? 'Summarizing...' : 'TL;DR'}</Text>
              </TouchableOpacity>
            </View>
            {aiSummary ? <Text style={styles.aiSummaryText}>{aiSummary}</Text> : null}
            <View style={styles.qaRow}>
              <TextInput
                style={styles.qaInput}
                placeholder="Ask a question about this article..."
                placeholderTextColor={ZuvoTheme.muted}
                value={qaQuestion}
                onChangeText={setQaQuestion}
              />
              <TouchableOpacity style={styles.aiBtn} onPress={handleAskAi} disabled={qaLoading}>
                <Text style={styles.aiBtnText}>{qaLoading ? '...' : 'Ask'}</Text>
              </TouchableOpacity>
            </View>
            {qaAnswer ? <Text style={styles.aiSummaryText}>{qaAnswer}</Text> : null}
          </View>

          <View style={styles.stats}>
            <TouchableOpacity
              style={styles.stat}
              onPress={async () => {
                if (!post?._id) return;
                const prevLiked = liked;
                const prevCount = likesCount;
                const next = !prevLiked;
                setLiked(next);
                setLikesCount(next ? prevCount + 1 : Math.max(0, prevCount - 1));
                try {
                  const res = await api.post('/api/v1/interactions/like', { postId: post._id, action: next ? 'like' : 'unlike' });
                  if (typeof res.data?.data?.likes === 'number') {
                    setLikesCount(res.data.data.likes);
                  }
                } catch {
                  setLiked(prevLiked);
                  setLikesCount(prevCount);
                  showToast('Could not update like.', 'error');
                }
              }}
            >
              <Ionicons name={liked ? 'heart' : 'heart-outline'} size={18} color={liked ? ZuvoTheme.danger : ZuvoTheme.secondary} />
              <Text style={styles.statText}>{likesCount} likes</Text>
            </TouchableOpacity>

            <View style={styles.stat}>
              <Ionicons name="chatbubble-outline" size={17} color={ZuvoTheme.secondary} />
              <Text style={styles.statText}>{comments.length || post.commentsCount || 0} comments</Text>
            </View>

            <TouchableOpacity
              style={styles.stat}
              onPress={async () => {
                if (!post?._id) return;
                try {
                  const res = await api.post('/api/v1/interactions/save', { postId: post._id });
                  const isSaved = Boolean(res.data?.isSaved ?? !saved);
                  setSaved(isSaved);
                  showToast(isSaved ? 'Saved to bookmarks' : 'Removed from bookmarks', 'info');
                } catch {
                  showToast('Could not bookmark post.', 'error');
                }
              }}
            >
              <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={17} color={saved ? ZuvoTheme.success : ZuvoTheme.secondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.stat}
              onPress={async () => {
                if (!post?._id) return;
                await Share.share({ message: `${post.title || 'Check out this post on Zuvo'}` });
              }}
            >
              <Ionicons name="share-outline" size={17} color={ZuvoTheme.secondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.stat}
              onPress={() => {
                if (!post?._id) return;
                Alert.alert('Post Options', 'Choose an action', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Hide Post',
                    onPress: async () => {
                      await api.post('/api/v1/interactions/hide', { postId: post._id }).catch(() => {});
                      router.back();
                    },
                  },
                  {
                    text: 'Report Post',
                    style: 'destructive',
                    onPress: () => setReportTarget({ type: 'post', id: post._id }),
                  },
                ]);
              }}
            >
              <Ionicons name="flag-outline" size={17} color={ZuvoTheme.secondary} />
            </TouchableOpacity>
          </View>

          <View style={[styles.aiBox, { marginTop: 18 }]}>
            <Text style={styles.aiTitle}>Comments ({comments.length})</Text>
            <View style={styles.qaRow}>
              <TextInput
                style={styles.qaInput}
                placeholder="Write a comment..."
                placeholderTextColor={ZuvoTheme.muted}
                value={commentText}
                onChangeText={setCommentText}
              />
              <TouchableOpacity
                style={styles.aiBtn}
                onPress={async () => {
                  if (!post?._id || !commentText.trim()) return;
                  try {
                    const res = await api.post('/api/v1/interactions/comments', {
                      postId: post._id,
                      content: commentText.trim(),
                    });
                    if (res.data?.data) {
                      setComments(prev => [res.data.data, ...prev]);
                    }
                    setCommentText('');
                  } catch {
                    Alert.alert('Error', 'Could not post comment.');
                  }
                }}
              >
                <Text style={styles.aiBtnText}>Post</Text>
              </TouchableOpacity>
            </View>
            {comments.map((c: any) => (
              <CommentThreadItem
                key={c._id}
                comment={c}
                postId={post._id}
                currentUserId={user?.id}
                onDelete={(cid) => setComments(prev => prev.filter(item => item._id !== cid))}
                onUpdate={(cid, nextText) => setComments(prev => prev.map(item => item._id === cid ? { ...item, content: nextText, isEdited: true } : item))}
                onReport={(cid) => setReportTarget({ type: 'comment', id: cid })}
                onLikeUpdate={(cid, isLikedNow, nextLikes) =>
                  setComments(prev => prev.map(item => item._id === cid ? { ...item, isLiked: isLikedNow, likesCount: nextLikes } : item))
                }
              />
            ))}
          </View>

          {relatedPosts.length > 0 ? (
            <View style={[styles.aiBox, { marginTop: 14 }]}>
              <Text style={styles.aiTitle}>Related Posts</Text>
              {relatedPosts.map((rp: any) => (
                <TouchableOpacity key={rp._id} onPress={() => router.push(`/post/${rp.slug || rp._id}` as Href)} style={{ paddingVertical: 6 }}>
                  <Text style={{ color: ZuvoTheme.accent, fontSize: 13, fontWeight: '600' }}>{rp.title}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </ScrollView>
      ) : null}

      <ReportModal
        visible={Boolean(reportTarget)}
        targetType={reportTarget?.type || 'post'}
        targetId={reportTarget?.id || null}
        onClose={() => setReportTarget(null)}
      />
    </View>
  );
}

function VideoMediaCard({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
  });
  return (
    <View style={{ width: '100%', height: 240, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', marginBottom: 16 }}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls />
    </View>
  );
}

function CommentThreadItem({
  comment,
  postId,
  currentUserId,
  onDelete,
  onUpdate,
  onReport,
  onLikeUpdate,
}: {
  comment: any;
  postId: string;
  currentUserId?: string;
  onDelete: (id: string) => void;
  onUpdate: (id: string, content: string) => void;
  onReport: (id: string) => void;
  onLikeUpdate: (id: string, isLiked: boolean, likesCount: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(comment.content || '');
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replies, setReplies] = useState<any[]>([]);
  const [showReplies, setShowReplies] = useState(false);
  const [loadingReplies, setLoadingReplies] = useState(false);

  const authorId = comment.user?._id || comment.user?.id || (typeof comment.user === 'string' ? comment.user : '');
  const isOwner = Boolean(currentUserId && authorId && String(currentUserId) === String(authorId));

  const toggleReplies = async () => {
    if (!showReplies && replies.length === 0) {
      setLoadingReplies(true);
      try {
        const res = await api.get(`/api/v1/interactions/comments/replies/${comment._id}`);
        setReplies(Array.isArray(res.data?.data) ? res.data.data : []);
      } catch {}
      setLoadingReplies(false);
    }
    setShowReplies((v) => !v);
  };

  const submitReply = async () => {
    if (!replyText.trim()) return;
    try {
      const res = await api.post('/api/v1/interactions/comments', {
        postId,
        content: replyText.trim(),
        parentCommentId: comment._id,
      });
      if (res.data?.data) {
        setReplies((prev) => [...prev, res.data.data]);
      }
      setReplyText('');
      setReplyOpen(false);
      setShowReplies(true);
    } catch {
      Alert.alert('Error', 'Could not post reply.');
    }
  };

  const saveEdit = async () => {
    if (!editText.trim()) return;
    try {
      await api.put(`/api/v1/interactions/comments/${comment._id}`, { content: editText.trim() });
      onUpdate(comment._id, editText.trim());
      setEditing(false);
    } catch {
      Alert.alert('Error', 'Could not edit comment.');
    }
  };

  const removeComment = async () => {
    try {
      await api.delete(`/api/v1/interactions/comments/${comment._id}`);
      onDelete(comment._id);
    } catch {
      Alert.alert('Error', 'Could not delete comment.');
    }
  };

  return (
    <View style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: ZuvoTheme.border, gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: ZuvoTheme.primary, fontSize: 12, fontWeight: '600' }}>
          {comment.user?.name || comment.user?.username || 'User'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {isOwner ? (
            <>
              <TouchableOpacity onPress={() => { setEditText(comment.content || ''); setEditing((v) => !v); }}>
                <Ionicons name="create-outline" size={14} color={ZuvoTheme.secondary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={removeComment}>
                <Ionicons name="trash-outline" size={14} color={ZuvoTheme.danger} />
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity onPress={() => onReport(comment._id)}>
              <Ionicons name="flag-outline" size={14} color={ZuvoTheme.secondary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={async () => {
              const action = comment.isLiked ? 'unlike' : 'like';
              try {
                const res = await api.post('/api/v1/interactions/comments/like', { commentId: comment._id, action });
                const serverLikes = res.data?.data?.likes;
                onLikeUpdate(
                  comment._id,
                  !comment.isLiked,
                  typeof serverLikes === 'number'
                    ? serverLikes
                    : Math.max(0, (comment.likesCount || 0) + (action === 'like' ? 1 : -1))
                );
              } catch {
                Alert.alert('Error', 'Could not update comment like.');
              }
            }}
          >
            <Text style={{ color: comment.isLiked ? ZuvoTheme.danger : ZuvoTheme.secondary, fontSize: 12 }}>
              ♥ {comment.likesCount || 0}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {editing ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            style={[styles.qaInput, { flex: 1, height: 36 }]}
            value={editText}
            onChangeText={setEditText}
          />
          <TouchableOpacity style={styles.aiBtn} onPress={saveEdit}>
            <Text style={styles.aiBtnText}>Save</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <Text style={{ color: ZuvoTheme.accent, fontSize: 13 }}>
          {comment.content}{comment.isEdited ? ' (edited)' : ''}
        </Text>
      )}

      <View style={{ flexDirection: 'row', gap: 14 }}>
        <TouchableOpacity onPress={() => setReplyOpen((v) => !v)}>
          <Text style={{ color: ZuvoTheme.secondary, fontSize: 11, fontWeight: '600' }}>Reply</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={toggleReplies}>
          <Text style={{ color: ZuvoTheme.primary, fontSize: 11, fontWeight: '600' }}>
            {loadingReplies ? 'Loading...' : showReplies ? 'Hide Replies' : 'View Replies'}
          </Text>
        </TouchableOpacity>
      </View>

      {replyOpen && (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingLeft: 12 }}>
          <TextInput
            style={[styles.qaInput, { flex: 1, height: 36 }]}
            placeholder="Write a reply..."
            placeholderTextColor={ZuvoTheme.muted}
            value={replyText}
            onChangeText={setReplyText}
          />
          <TouchableOpacity style={styles.aiBtn} onPress={submitReply}>
            <Text style={styles.aiBtnText}>Send</Text>
          </TouchableOpacity>
        </View>
      )}

      {showReplies && replies.map((r: any) => (
        <View key={r._id} style={{ paddingLeft: 14, borderLeftWidth: 1, borderLeftColor: ZuvoTheme.borderStrong, marginTop: 4 }}>
          <Text style={{ color: ZuvoTheme.primary, fontSize: 11, fontWeight: '600' }}>
            {r.user?.name || r.user?.username || 'User'}
          </Text>
          <Text style={{ color: ZuvoTheme.accent, fontSize: 12 }}>{r.content}</Text>
        </View>
      ))}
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: ZuvoTheme.border,
    gap: 12,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    color: ZuvoTheme.primary,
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
    backgroundColor: ZuvoTheme.surfaceElevated,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 44,
    height: 44,
  },
  avatarText: {
    color: ZuvoTheme.accent,
    fontWeight: 'bold',
    fontSize: 18,
  },
  authorMeta: {
    flex: 1,
  },
  authorName: {
    color: ZuvoTheme.primary,
    fontSize: 15,
    fontWeight: '600',
  },
  postTime: {
    color: ZuvoTheme.muted,
    fontSize: 12,
    marginTop: 2,
  },
  title: {
    color: ZuvoTheme.primary,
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
    color: ZuvoTheme.accent,
    fontSize: 13,
    fontWeight: '500',
  },
  image: {
    width: '100%',
    height: 220,
    borderRadius: 16,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    marginBottom: 18,
  },
  stats: {
    flexDirection: 'row',
    gap: 22,
    marginTop: 28,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: ZuvoTheme.border,
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statText: {
    color: ZuvoTheme.secondary,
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
    color: ZuvoTheme.primary,
    fontSize: 18,
    fontWeight: '600',
  },
  stateText: {
    color: ZuvoTheme.secondary,
    fontSize: 14,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 8,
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
  aiBox: {
    marginTop: 20,
    padding: 14,
    borderRadius: 16,
    backgroundColor: ZuvoTheme.surface,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    gap: 10,
  },
  aiHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  aiTitle: { color: ZuvoTheme.primary, fontWeight: '700', fontSize: 14 },
  aiBtn: {
    backgroundColor: ZuvoTheme.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  aiBtnText: { color: ZuvoTheme.primaryForeground, fontWeight: '700', fontSize: 12 },
  aiSummaryText: { color: ZuvoTheme.accent, fontSize: 13, lineHeight: 19 },
  qaRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  qaInput: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    paddingHorizontal: 12,
    color: ZuvoTheme.primary,
    fontSize: 13,
  },
});
