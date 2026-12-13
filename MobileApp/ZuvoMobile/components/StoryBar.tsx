import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useZuvoTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { safeImageUri } from '../utils/media';

interface StoryItem {
  _id: string;
  caption?: string;
  backgroundColor?: string;
  privacy?: 'public' | 'followers' | 'close_friends';
  media?: { url?: string; type?: 'image' | 'video' | 'text'; publicId?: string };
  viewsCount?: number;
}

interface StoryRing {
  author: { _id?: string; id?: string; name?: string; username?: string; avatar?: string };
  stories: StoryItem[];
  hasUnseen: boolean;
  isOwn?: boolean;
}

const STORY_COLORS = ['#18181B', '#0F172A', '#4C0519', '#064E3B', '#2E1065', '#451A03'];

export function StoryBar() {
  const { user } = useAuth();
  const { config, isModuleEnabled } = useWorkspace();
  const { theme } = useZuvoTheme();
  const { showToast } = useToast();

  const enabled = Boolean(user) && isModuleEnabled('stories') && config.homeWidgets?.storyBar !== false;
  const [rings, setRings] = useState<StoryRing[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [viewerRingIdx, setViewerRingIdx] = useState<number | null>(null);
  const [viewerItemIdx, setViewerItemIdx] = useState(0);

  const [caption, setCaption] = useState('');
  const [bgColor, setBgColor] = useState('#18181B');
  const [privacy, setPrivacy] = useState<'followers' | 'close_friends' | 'public'>('followers');
  const [pickedAsset, setPickedAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [replyText, setReplyText] = useState('');

  const loadStories = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await api.get('/api/v1/stories/feed');
      if (res.data?.success) {
        setRings(Array.isArray(res.data.data) ? res.data.data : []);
      }
    } catch {
      // fail silently on feed load
    }
  }, [enabled]);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  const activeRing = viewerRingIdx !== null ? rings[viewerRingIdx] : null;
  const activeStory = activeRing?.stories?.[viewerItemIdx] || null;

  useEffect(() => {
    if (!activeStory?._id) return;
    api.post(`/api/v1/stories/${activeStory._id}/view`).catch(() => {});
  }, [activeStory?._id]);

  const handlePickMedia = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (!res.canceled && res.assets[0]) setPickedAsset(res.assets[0]);
  };

  const handleCreateStory = async () => {
    if (!pickedAsset && !caption.trim()) {
      showToast('Add a photo or caption text', 'error');
      return;
    }
    setPublishing(true);
    try {
      let mediaPayload: any = { type: 'text', url: '', publicId: '' };
      if (pickedAsset) {
        const formData = new FormData();
        formData.append('file', { uri: pickedAsset.uri, name: 'story.jpg', type: 'image/jpeg' } as any);
        const up = await api.post('/api/v1/media/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        if (up.data?.data?.url) {
          mediaPayload = { url: up.data.data.url, type: 'image', publicId: up.data.data.publicId || '' };
        }
      }
      await api.post('/api/v1/stories', {
        media: mediaPayload,
        caption: caption.trim(),
        backgroundColor: bgColor,
        privacy,
      });
      setComposerOpen(false);
      setCaption('');
      setPickedAsset(null);
      showToast('Story posted for 24h!', 'success');
      loadStories();
    } catch {
      showToast('Could not publish story', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleReply = async () => {
    if (!activeStory?._id || !replyText.trim()) return;
    try {
      await api.post(`/api/v1/stories/${activeStory._id}/reply`, { content: replyText.trim() });
      setReplyText('');
      showToast('Reply sent to DMs!', 'success');
    } catch {
      showToast('Could not send reply', 'error');
    }
  };

  if (!enabled) return null;

  return (
    <View style={{ marginBottom: 16 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        <TouchableOpacity style={styles.ringWrap} onPress={() => setComposerOpen(true)}>
          <View style={[styles.addCircle, { borderColor: theme.success, backgroundColor: theme.surface }]}>
            {safeImageUri(user?.avatar) ? (
              <Image source={{ uri: safeImageUri(user?.avatar)! }} style={styles.avatarImg} />
            ) : (
              <Ionicons name="sparkles" size={20} color={theme.success} />
            )}
            <View style={[styles.plusBadge, { backgroundColor: theme.success }]}>
              <Ionicons name="add" size={12} color="#09090B" />
            </View>
          </View>
          <Text numberOfLines={1} style={[styles.ringLabel, { color: theme.secondary }]}>Add Story</Text>
        </TouchableOpacity>

        {rings.map((ring, idx) => {
          const av = safeImageUri(ring.author?.avatar);
          return (
            <TouchableOpacity
              key={ring.author?._id || idx}
              style={styles.ringWrap}
              onPress={() => {
                setViewerRingIdx(idx);
                setViewerItemIdx(0);
              }}
            >
              <View
                style={[
                  styles.storyBorder,
                  { borderColor: ring.hasUnseen ? '#10B981' : theme.borderStrong },
                ]}
              >
                {av ? (
                  <Image source={{ uri: av }} style={styles.avatarImg} />
                ) : (
                  <Text style={{ color: theme.primary, fontWeight: '700' }}>
                    {(ring.author?.name || ring.author?.username || 'Z').charAt(0).toUpperCase()}
                  </Text>
                )}
              </View>
              <Text numberOfLines={1} style={[styles.ringLabel, { color: theme.primary }]}>
                {ring.isOwn ? 'Your Story' : ring.author?.username || ring.author?.name || 'User'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Modal visible={composerOpen} transparent animationType="slide" onRequestClose={() => setComposerOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create 24h Story</Text>
              <TouchableOpacity onPress={() => setComposerOpen(false)}>
                <Ionicons name="close" size={22} color="#FAFAFA" />
              </TouchableOpacity>
            </View>

            <View style={[styles.storyPreview, { backgroundColor: bgColor }]}>
              {pickedAsset ? <Text style={{ color: '#6EE7B7', fontSize: 12, marginBottom: 6 }}>Photo attached</Text> : null}
              <TextInput
                style={styles.storyInput}
                placeholder="Write a story caption..."
                placeholderTextColor="rgba(255,255,255,0.5)"
                multiline
                maxLength={280}
                value={caption}
                onChangeText={setCaption}
              />
            </View>

            <View style={styles.colorRow}>
              {STORY_COLORS.map((hex) => (
                <TouchableOpacity
                  key={hex}
                  onPress={() => setBgColor(hex)}
                  style={[styles.colorDot, { backgroundColor: hex }, bgColor === hex && styles.colorDotActive]}
                />
              ))}
            </View>

            <View style={styles.privacyRow}>
              {(['followers', 'close_friends', 'public'] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  onPress={() => setPrivacy(p)}
                  style={[styles.privPill, privacy === p && styles.privPillActive]}
                >
                  <Text style={{ color: privacy === p ? '#09090B' : '#A1A1AA', fontSize: 11, fontWeight: '700' }}>
                    {p.replace('_', ' ')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity onPress={handlePickMedia} style={styles.outlineBtn}>
                <Text style={{ color: '#FAFAFA', fontSize: 12, fontWeight: '600' }}>
                  {pickedAsset ? 'Change Photo' : 'Add Photo'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleCreateStory} disabled={publishing} style={styles.shareBtn}>
                {publishing ? (
                  <ActivityIndicator size="small" color="#09090B" />
                ) : (
                  <Text style={{ color: '#09090B', fontSize: 13, fontWeight: '700' }}>Share Story</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(activeStory)} transparent animationType="fade" onRequestClose={() => setViewerRingIdx(null)}>
        <View style={[styles.viewerWrap, { backgroundColor: activeStory?.backgroundColor || '#09090B' }]}>
          {activeStory?.media?.url ? (
            <Image source={{ uri: activeStory.media.url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : null}

          <View style={styles.viewerTop}>
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
              @{activeRing?.author?.username || 'creator'} · {activeStory?.privacy}
            </Text>
            <TouchableOpacity onPress={() => setViewerRingIdx(null)}>
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={styles.viewerTapArea}>
            <TouchableOpacity
              style={{ flex: 1, height: '100%' }}
              onPress={() => {
                if (viewerItemIdx > 0) setViewerItemIdx((i) => i - 1);
                else if (viewerRingIdx !== null && viewerRingIdx > 0) {
                  setViewerRingIdx(viewerRingIdx - 1);
                  setViewerItemIdx(0);
                }
              }}
            />
            {activeStory?.caption ? (
              <View style={styles.captionBox}>
                <Text style={{ color: '#FFFFFF', fontSize: 15, textAlign: 'center', fontWeight: '600' }}>
                  {activeStory.caption}
                </Text>
              </View>
            ) : null}
            <TouchableOpacity
              style={{ flex: 1, height: '100%' }}
              onPress={() => {
                if (activeRing && viewerItemIdx < activeRing.stories.length - 1) setViewerItemIdx((i) => i + 1);
                else if (viewerRingIdx !== null && viewerRingIdx < rings.length - 1) {
                  setViewerRingIdx(viewerRingIdx + 1);
                  setViewerItemIdx(0);
                } else setViewerRingIdx(null);
              }}
            />
          </View>

          {!activeRing?.isOwn && (
            <View style={styles.replyBar}>
              <TextInput
                style={styles.replyInput}
                placeholder="Reply to story..."
                placeholderTextColor="rgba(255,255,255,0.6)"
                value={replyText}
                onChangeText={setReplyText}
              />
              <TouchableOpacity style={styles.replyBtn} onPress={handleReply}>
                <Ionicons name="send" size={16} color="#09090B" />
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 12, paddingVertical: 4 },
  ringWrap: { alignItems: 'center', width: 64, gap: 5 },
  addCircle: { width: 58, height: 58, borderRadius: 29, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  storyBorder: { width: 58, height: 58, borderRadius: 29, borderWidth: 2.5, padding: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#18181B' },
  avatarImg: { width: '100%', height: '100%', borderRadius: 26 },
  plusBadge: { position: 'absolute', bottom: -2, right: -2, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#09090B' },
  ringLabel: { fontSize: 11, fontWeight: '500' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#111113', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, gap: 14 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: '#FAFAFA', fontSize: 16, fontWeight: '700' },
  storyPreview: { height: 150, borderRadius: 14, padding: 14, justifyContent: 'center', alignItems: 'center' },
  storyInput: { color: '#FFFFFF', fontSize: 15, textAlign: 'center', width: '100%' },
  colorRow: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  colorDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  colorDotActive: { borderWidth: 2.5, borderColor: '#FFFFFF' },
  privacyRow: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  privPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: '#18181B' },
  privPillActive: { backgroundColor: '#FFFFFF' },
  modalActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 },
  outlineBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  shareBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, backgroundColor: '#10B981' },
  viewerWrap: { flex: 1, justifyContent: 'space-between', paddingTop: 50, paddingBottom: 32, paddingHorizontal: 16 },
  viewerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 10 },
  viewerTapArea: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  captionBox: { position: 'absolute', left: 20, right: 20, backgroundColor: 'rgba(0,0,0,0.5)', padding: 12, borderRadius: 12 },
  replyBar: { flexDirection: 'row', gap: 8, alignItems: 'center', zIndex: 10 },
  replyInput: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, color: '#FFFFFF', fontSize: 13 },
  replyBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#10B981', alignItems: 'center', justifyContent: 'center' },
});
