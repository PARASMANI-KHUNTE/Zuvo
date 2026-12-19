import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../utils/api';
import { DEV_BUILD_NOTICE, isNativeWebRtcAvailable } from '../../utils/livekitCapability';
import { useAuth } from '../../context/AuthContext';
import { ZuvoTheme } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';

export default function SpaceRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();
  const { user } = useAuth();

  const [space, setSpace] = useState<any>(null);
  const [canPublish, setCanPublish] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [loading, setLoading] = useState(true);

  const viewerId = String(user?.id || (user as any)?._id || '');
  const hasNativeRtc = isNativeWebRtcAvailable();

  const joinRoom = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await api.post(`/api/v1/spaces/${id}/join`);
      const data = res.data?.data;
      setSpace(data.space);
      setCanPublish(Boolean(data.canPublish));
      setHandRaised(Array.isArray(data.space?.handRaisedIds) && data.space.handRaisedIds.includes(viewerId));
    } catch {
      setSpace(null);
    } finally {
      setLoading(false);
    }
  }, [id, viewerId]);

  useEffect(() => {
    joinRoom();
  }, [joinRoom]);

  const isHost = Boolean(viewerId && space?.hostId?.toString() === viewerId);

  const handleRaiseHand = async () => {
    const res = await api.post(`/api/v1/spaces/${id}/hand`).catch(() => null);
    if (res?.data?.success) setHandRaised(Boolean(res.data.data.raised));
  };

  const handlePromote = async (targetUserId: string) => {
    try {
      const res = await api.patch(`/api/v1/spaces/${id}/speakers/${targetUserId}`, { action: 'promote' });
      const nextSpeakerIds = res.data?.data?.speakerIds;
      setSpace((prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...(Array.isArray(nextSpeakerIds) ? { speakerIds: nextSpeakerIds } : {}),
          handRaisedIds: Array.isArray(prev.handRaisedIds)
            ? prev.handRaisedIds.filter((uid: any) => String(uid) !== String(targetUserId))
            : [],
        };
      });
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not promote speaker.');
    }
  };

  const handleEnd = async () => {
    await api.post(`/api/v1/spaces/${id}/end`).catch(() => null);
    Alert.alert('Ended', 'Audio Space ended.');
    router.back();
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={ZuvoTheme.primary} />
      </View>
    );
  }

  if (!space) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Text style={{ color: ZuvoTheme.secondary }}>Space not found.</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <View style={[styles.topBar, { borderColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.primary} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: theme.primary }]}>Audio Space</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.stageCard}>
          <Text style={styles.liveTag}>LIVE · {space.viewerCount || 1} listeners</Text>
          <Text style={styles.title}>{space.title}</Text>
          <Text style={styles.sub}>Role: {isHost ? 'Host' : canPublish ? 'Speaker' : 'Listener'}</Text>
        </View>

        {!hasNativeRtc ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeText}>{DEV_BUILD_NOTICE}</Text>
          </View>
        ) : null}

        <View style={styles.stageCard}>
          <Text style={styles.sectionTitle}>SPEAKERS ON STAGE</Text>
          {(space.speakers || []).map((sp: any) => (
            <Text key={sp._id} style={styles.sub}>• {sp.name} ({sp._id === space.hostId ? 'Host' : 'Speaker'})</Text>
          ))}
        </View>

        {isHost && Array.isArray(space.handRaisedIds) && space.handRaisedIds.length > 0 ? (
          <View style={styles.stageCard}>
            <Text style={styles.sectionTitle}>RAISED HANDS</Text>
            {space.handRaisedIds.map((uid: string) => (
              <TouchableOpacity key={uid} style={styles.promoteBtn} onPress={() => handlePromote(uid)}>
                <Text style={styles.promoteText}>+ Invite Speaker ({uid.slice(-4)})</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {!canPublish ? (
            <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: handRaised ? '#F59E0B' : ZuvoTheme.surfaceElevated }]} onPress={handleRaiseHand}>
              <Text style={[styles.actionText, handRaised && { color: '#000' }]}>
                {handRaised ? 'Lower Hand' : 'Request to Speak'}
              </Text>
            </TouchableOpacity>
          ) : null}
          {isHost ? (
            <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#EF4444' }]} onPress={handleEnd}>
              <Text style={[styles.actionText, { color: '#FFF' }]}>End Space</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { fontSize: 17, fontWeight: '700' },
  content: { padding: 18, gap: 12 },
  stageCard: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: 'rgba(139,92,246,0.35)', borderRadius: 16, padding: 16, gap: 6 },
  liveTag: { color: '#C4B5FD', fontSize: 11, fontWeight: '700' },
  title: { color: ZuvoTheme.primary, fontSize: 18, fontWeight: '800' },
  sub: { color: ZuvoTheme.secondary, fontSize: 13 },
  sectionTitle: { color: ZuvoTheme.muted, fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  noticeCard: { backgroundColor: 'rgba(245,158,11,0.12)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)', borderRadius: 12, padding: 12 },
  noticeText: { color: '#FDE68A', fontSize: 12 },
  promoteBtn: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: 'rgba(16,185,129,0.2)' },
  promoteText: { color: '#34D399', fontSize: 12, fontWeight: '700' },
  actionBtn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  actionText: { color: ZuvoTheme.primary, fontWeight: '700', fontSize: 13 },
});
