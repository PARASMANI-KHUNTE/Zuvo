import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Image, RefreshControl, ActivityIndicator } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ZuvoTheme } from '@/constants/theme';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { timeAgo } from '../utils/format';
import { safeImageUri } from '../utils/media';

type NotificationType = 'LIKE' | 'FOLLOW' | 'FOLLOW_REQUEST' | 'FOLLOW_ACCEPTED' | 'COMMENT' | 'SYSTEM' | string;

interface NotificationItem {
  _id: string;
  type: NotificationType;
  targetId?: string;
  actor?: { id?: string; name?: string; username?: string; avatar?: string };
  content?: string;
  message?: string;
  createdAt: string;
  isRead: boolean;
}

const typeIcon = (type: NotificationType) => {
  switch (type) {
    case 'LIKE': return 'heart';
    case 'FOLLOW': return 'person-add';
    case 'COMMENT': return 'chatbubble';
    default: return 'notifications';
  }
};

const typeColor = (type: NotificationType) => {
  switch (type) {
    case 'LIKE': return ZuvoTheme.danger;
    case 'FOLLOW': return ZuvoTheme.info;
    case 'COMMENT': return ZuvoTheme.success;
    default: return ZuvoTheme.accent;
  }
};

const buildMessage = (notif: NotificationItem) => {
  const name = notif.actor?.name || notif.actor?.username || 'Someone';
  switch (notif.type) {
    case 'LIKE': return `${name} liked your post.`;
    case 'FOLLOW': return `${name} started following you.`;
    case 'COMMENT': return `${name} commented on your post.`;
    case 'SYSTEM': return notif.content || notif.message || `${name} sent an alert.`;
    default: return notif.content || notif.message || `${name} sent you a notification.`;
  }
};

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filterType, setFilterType] = useState<'ALL' | 'LIKE' | 'FOLLOW' | 'COMMENT'>('ALL');
  const [followRequests, setFollowRequests] = useState<any[]>([]);
  const [followMap, setFollowMap] = useState<Record<string, 'following' | 'requested' | 'none'>>({});
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(async (isRefresh = false, pageNum = 1) => {
    if (isRefresh) setRefreshing(true);
    else if (pageNum > 1) setLoadingMore(true);
    else setLoading(true);

    try {
      const myId = user?.id;
      const calls: Promise<any>[] = [
        api.get(`/api/v1/notifications?page=${pageNum}&limit=20`),
      ];
      if (pageNum === 1) {
        calls.push(api.get('/api/v1/interactions/relationships/requests'));
        if (myId) {
          calls.push(api.get(`/api/v1/interactions/relationships/${myId}/following?limit=1000`));
        }
      }

      const settled = await Promise.allSettled(calls);
      const res = settled[0];
      const reqRes = settled[1];
      const followingRes = settled[2];

      if (res.status === 'fulfilled') {
        const data = res.value.data?.data;
        const incoming: NotificationItem[] = Array.isArray(data) ? data : [];
        setNotifications(prev => (pageNum === 1 ? incoming : [...prev, ...incoming]));
        setPage(pageNum);
        setHasMore(Boolean(res.value.data?.pagination?.hasMore));
        setError(null);
      } else {
        const reason: any = res.reason;
        setError(reason?.response?.data?.message || 'Could not load notifications.');
      }
      if (reqRes && reqRes.status === 'fulfilled') {
        setFollowRequests(Array.isArray(reqRes.value.data?.data) ? reqRes.value.data.data : []);
      }
      if (followingRes && followingRes.status === 'fulfilled') {
        const rows = followingRes.value.data?.data || [];
        const map: Record<string, 'following' | 'requested' | 'none'> = {};
        for (const r of rows) {
          const uid = r.id || r._id;
          if (uid) map[String(uid)] = 'following';
        }
        setFollowMap(prev => ({ ...map, ...prev }));
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, [user?.id]);

  React.useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const markAsRead = async (id: string) => {
    setNotifications(prev => prev.map(n => (n._id === id ? { ...n, isRead: true } : n)));
    try {
      await api.patch(`/api/v1/notifications/${id}/read`);
    } catch {
      // Non-critical: keep optimistic state.
    }
  };

  const markAllRead = async () => {
    const hadUnread = notifications.some(n => !n.isRead);
    if (!hadUnread) return;
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    try {
      await api.patch('/api/v1/notifications/read-all');
    } catch {
      // Non-critical: keep optimistic state.
    }
  };

  const handleNotificationPress = (item: NotificationItem) => {
    if (!item.isRead) {
      markAsRead(item._id);
    }
    if ((item.type === 'LIKE' || item.type === 'COMMENT') && item.targetId) {
      router.push(`/post/${item.targetId}` as Href);
    } else if (item.actor?.username) {
      router.push(`/profile/${item.actor.username}` as Href);
    }
  };

  const handleFollowBack = async (actorId: string) => {
    if (!actorId || (followMap[actorId] && followMap[actorId] !== 'none')) return;
    setFollowMap(prev => ({ ...prev, [actorId]: 'following' }));
    try {
      const res = await api.post('/api/v1/interactions/follow', { userId: actorId });
      const status = (res.data?.status || 'following') as 'following' | 'requested' | 'none';
      setFollowMap(prev => ({ ...prev, [actorId]: status }));
    } catch {
      setFollowMap(prev => ({ ...prev, [actorId]: 'none' }));
      showToast('Could not follow user.', 'error');
    }
  };

  const renderItem = ({ item }: { item: NotificationItem }) => {
    const actorId = item.actor?.id ? String(item.actor.id) : '';
    const followState = actorId ? followMap[actorId] : undefined;
    return (
      <TouchableOpacity
        style={[styles.item, !item.isRead && styles.itemUnread]}
        onPress={() => handleNotificationPress(item)}
        activeOpacity={0.7}
      >
        <View style={[styles.iconBubble, { backgroundColor: `${typeColor(item.type)}20` }]}>
          <Ionicons name={typeIcon(item.type) as any} size={18} color={typeColor(item.type)} />
        </View>

        <View style={styles.itemBody}>
          <Text style={styles.itemText}>{buildMessage(item)}</Text>
          <Text style={styles.itemTime}>{timeAgo(item.createdAt)}</Text>
        </View>

        {item.type === 'FOLLOW' && actorId ? (
          <TouchableOpacity
            onPress={() => handleFollowBack(actorId)}
            disabled={Boolean(followState && followState !== 'none')}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 8,
              backgroundColor: followState && followState !== 'none' ? ZuvoTheme.surfaceElevated : ZuvoTheme.primary,
            }}
          >
            <Text style={{ color: followState && followState !== 'none' ? ZuvoTheme.secondary : ZuvoTheme.primaryForeground, fontSize: 11, fontWeight: '600' }}>
              {followState === 'following' ? 'Following' : followState === 'requested' ? 'Requested' : 'Follow Back'}
            </Text>
          </TouchableOpacity>
        ) : safeImageUri(item.actor?.avatar) ? (
          <Image source={{ uri: safeImageUri(item.actor?.avatar)! }} style={styles.actorAvatar} />
        ) : !item.isRead ? (
          <View style={styles.unreadDot} />
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 24) }]}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={ZuvoTheme.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <TouchableOpacity style={styles.headerBtn} onPress={markAllRead}>
          <Ionicons name="checkmark-done" size={22} color={ZuvoTheme.primary} />
        </TouchableOpacity>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
        {(['ALL', 'LIKE', 'FOLLOW', 'COMMENT'] as const).map(t => (
          <TouchableOpacity
            key={t}
            onPress={() => setFilterType(t)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 14,
              backgroundColor: filterType === t ? ZuvoTheme.primary : ZuvoTheme.surfaceSubtle,
              borderWidth: 1,
              borderColor: filterType === t ? ZuvoTheme.primary : ZuvoTheme.border,
            }}
          >
            <Text style={{ color: filterType === t ? ZuvoTheme.primaryForeground : ZuvoTheme.secondary, fontSize: 11, fontWeight: '700' }}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {followRequests.length > 0 ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 6 }}>
          <Text style={{ color: ZuvoTheme.secondary, fontSize: 12, fontWeight: '600' }}>Follow Requests ({followRequests.length})</Text>
          {followRequests.map((reqItem: any) => {
            const reqId = reqItem.id || reqItem._id;
            const reqUser = reqItem.user || reqItem.follower;
            return (
              <View key={reqId} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, padding: 10, borderRadius: 10 }}>
                <Text style={{ color: ZuvoTheme.primary, fontSize: 13 }}>{reqUser?.name || reqUser?.username || 'User'}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    onPress={async () => {
                      try {
                        await api.put(`/api/v1/interactions/relationships/requests/${reqId}/accept`);
                        setFollowRequests(prev => prev.filter(r => (r.id || r._id) !== reqId));
                        showToast('Follow request accepted', 'success');
                      } catch {
                        showToast('Could not accept follow request.', 'error');
                      }
                    }}
                    style={{ backgroundColor: '#065f46', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11 }}>Accept</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={async () => {
                      try {
                        await api.put(`/api/v1/interactions/relationships/requests/${reqId}/reject`);
                        setFollowRequests(prev => prev.filter(r => (r.id || r._id) !== reqId));
                        showToast('Follow request declined', 'info');
                      } catch {
                        showToast('Could not decline follow request.', 'error');
                      }
                    }}
                    style={{ backgroundColor: '#7f1d1d', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11 }}>Decline</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.list}>
          <SkeletonLoader count={4} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={44} color={ZuvoTheme.muted} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => fetchNotifications()}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filterType === 'ALL' ? notifications : notifications.filter(n => n.type === filterType)}
          keyExtractor={item => item._id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => fetchNotifications(true, 1)} tintColor={ZuvoTheme.primary} colors={[ZuvoTheme.primary]} />
          }
          ListFooterComponent={
            hasMore ? (
              <TouchableOpacity
                onPress={() => !loadingMore && fetchNotifications(false, page + 1)}
                disabled={loadingMore}
                style={{ alignSelf: 'center', marginTop: 8, marginBottom: 24, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 12, backgroundColor: ZuvoTheme.surfaceSubtle, borderWidth: 1, borderColor: ZuvoTheme.borderStrong }}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color={ZuvoTheme.primary} />
                ) : (
                  <Text style={{ color: ZuvoTheme.primary, fontSize: 12, fontWeight: '600' }}>Load More</Text>
                )}
              </TouchableOpacity>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="notifications-off-outline" size={48} color={ZuvoTheme.muted} />
              <Text style={styles.emptyTitle}>No notifications yet</Text>
              <Text style={styles.emptySub}>Likes, comments and new followers will land here.</Text>
            </View>
          }
        />
      )}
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
  list: {
    padding: 16,
    flexGrow: 1,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  itemUnread: {
    borderColor: ZuvoTheme.borderStrong,
    backgroundColor: ZuvoTheme.surfaceSubtle,
  },
  iconBubble: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  itemBody: {
    flex: 1,
  },
  itemText: {
    color: ZuvoTheme.accent,
    fontSize: 14,
    lineHeight: 20,
  },
  itemTime: {
    color: ZuvoTheme.muted,
    fontSize: 12,
    marginTop: 3,
  },
  actorAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: ZuvoTheme.primary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 32,
  },
  errorText: {
    color: ZuvoTheme.secondary,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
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
  emptyTitle: {
    color: ZuvoTheme.primary,
    fontSize: 17,
    fontWeight: '600',
    marginTop: 8,
  },
  emptySub: {
    color: ZuvoTheme.muted,
    fontSize: 13,
    textAlign: 'center',
  },
});
