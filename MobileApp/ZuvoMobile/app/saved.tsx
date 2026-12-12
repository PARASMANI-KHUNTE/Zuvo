import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../utils/api';
import { ZuvoTheme } from '@/constants/theme';
import { FeedPostCard, FeedPostItem } from '../components/FeedPostCard';
import { SkeletonLoader } from '../components/SkeletonLoader';

export default function SavedBookmarksScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [posts, setPosts] = useState<FeedPostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadSaved = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const savedRes = await api.get('/api/v1/interactions/saved?limit=30');
      const postIds: string[] = savedRes.data?.data?.postIds || [];
      if (postIds.length === 0) {
        setPosts([]);
        return;
      }
      const results = await Promise.all(
        postIds.map((id) =>
          api
            .get(`/api/v1/blogs/${id}`)
            .then((r) => r.data?.data || r.data)
            .catch(() => null)
        )
      );
      setPosts(results.filter(Boolean));
    } catch {
      setPosts([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSaved();
  }, [loadSaved]);

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style="light" />
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={ZuvoTheme.primary} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Saved Bookmarks</Text>
        <TouchableOpacity onPress={() => loadSaved(true)}>
          <Ionicons name="refresh" size={20} color={ZuvoTheme.primary} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.list}>
          <SkeletonLoader count={3} />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => <FeedPostCard item={item} />}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadSaved(true)} tintColor={ZuvoTheme.primary} />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="bookmark-outline" size={44} color={ZuvoTheme.muted} />
              <Text style={styles.emptyText}>No saved posts yet</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ZuvoTheme.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  topTitle: { color: ZuvoTheme.primary, fontSize: 18, fontWeight: '700' },
  list: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60, gap: 10 },
  emptyText: { color: ZuvoTheme.muted, fontSize: 14 },
});
