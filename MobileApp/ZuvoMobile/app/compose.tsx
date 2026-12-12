import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import api from '../utils/api';
import Markdown from '../components/markdown';
import { ZuvoTheme } from '@/constants/theme';

export default function ComposeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');
  const [status, setStatus] = useState<'published' | 'draft'>('published');
  const [previewMode, setPreviewMode] = useState(false);
  const [pickedAssets, setPickedAssets] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  const handleAiAssist = async () => {
    if (!content.trim() && !title.trim()) {
      Alert.alert('Add text first', 'Enter a title or draft to use AI Assist.');
      return;
    }
    setAiLoading(true);
    try {
      const [rewriteRes, tagsRes] = await Promise.all([
        api.post('/api/v1/blogs/ai/assist', { mode: 'rewrite', prompt: title, content }),
        api.post('/api/v1/blogs/ai/assist', { mode: 'tags', prompt: title, content }),
      ]);
      const polished = rewriteRes.data?.data?.text;
      const suggestedTags: string[] = tagsRes.data?.data?.tags || [];
      if (polished && !rewriteRes.data?.data?.isFallback) {
        setContent(polished);
      }
      if (!tags.trim() && suggestedTags.length > 0) {
        setTags(suggestedTags.join(', '));
      }
    } catch {
      Alert.alert('AI Assist', 'AI Assistant is temporarily unavailable.');
    } finally {
      setAiLoading(false);
    }
  };

  const handlePickMedia = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to attach media.');
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      selectionLimit: 5,
      quality: 0.85,
    });

    if (!res.canceled && res.assets?.length) {
      setPickedAssets((prev) => [...prev, ...res.assets].slice(0, 5));
    }
  };

  const handlePublish = async () => {
    if (!title.trim() || !content.trim()) {
      Alert.alert('Missing details', 'A title and body are required.');
      return;
    }
    if (title.trim().length > 100) {
      Alert.alert('Title too long', 'Keep the title under 100 characters.');
      return;
    }

    setLoading(true);
    try {
      const uploadedMedia: any[] = [];
      for (let i = 0; i < pickedAssets.length; i++) {
        const asset = pickedAssets[i];
        const isVideo = asset.type === 'video' || (asset.mimeType || '').startsWith('video/');
        const ext = isVideo ? 'mp4' : 'jpg';
        const mimeType = asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
        const filename = asset.fileName || `upload-${Date.now()}-${i}.${ext}`;
        const formData = new FormData();
        formData.append('file', {
          uri: asset.uri,
          name: filename,
          type: mimeType,
        } as any);

        const uploadRes = await api.post('/api/v1/media/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const uploaded = uploadRes.data?.data;
        if (uploaded?.url) {
          uploadedMedia.push({
            url: uploaded.url,
            publicId: uploaded.publicId,
            type: isVideo ? 'video' : 'image',
          });
        }
      }

      const tagList = tags
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      const res = await api.post('/api/v1/blogs', {
        title: title.trim(),
        content: content.trim(),
        tags: tagList,
        media: uploadedMedia,
        status,
      });

      if (res.status === 201 || res.data?.success) {
        router.back();
      } else {
        throw new Error(res.data?.message || 'Publish failed');
      }
    } catch (error: any) {
      const msg = error?.response?.data?.message || error.message || 'Could not publish your post.';
      Alert.alert('Publish Failed', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />

      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 24) }]}>
        <TouchableOpacity onPress={() => router.back()} disabled={loading} style={styles.headerBtn}>
          <Ionicons name="close" size={22} color={ZuvoTheme.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New Post</Text>
        <TouchableOpacity onPress={handlePublish} disabled={loading} style={styles.publishBtn}>
          {loading ? (
            <ActivityIndicator size="small" color={ZuvoTheme.primaryForeground} />
          ) : (
            <Text style={styles.publishBtnText}>{status === 'draft' ? 'Save Draft' : 'Publish'}</Text>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.toolbar}>
        <View style={styles.modeSwitch}>
          <TouchableOpacity
            style={[styles.modeBtn, !previewMode && styles.modeBtnActive]}
            onPress={() => setPreviewMode(false)}>
            <Text style={[styles.modeText, !previewMode && styles.modeTextActive]}>Write</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, previewMode && styles.modeBtnActive]}
            onPress={() => setPreviewMode(true)}>
            <Text style={[styles.modeText, previewMode && styles.modeTextActive]}>Preview</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.toolbarRight}>
          <TouchableOpacity style={styles.toolIconBtn} onPress={handleAiAssist} disabled={loading || aiLoading}>
            {aiLoading ? (
              <ActivityIndicator size="small" color={ZuvoTheme.primary} />
            ) : (
              <Ionicons name="sparkles-outline" size={18} color={ZuvoTheme.primary} />
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.toolIconBtn} onPress={handlePickMedia} disabled={loading}>
            <Ionicons name="image-outline" size={20} color={ZuvoTheme.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.draftPill, status === 'draft' && styles.draftPillActive]}
            onPress={() => setStatus((s) => (s === 'published' ? 'draft' : 'published'))}>
            <Text style={[styles.draftPillText, status === 'draft' && styles.draftPillTextActive]}>
              {status === 'draft' ? 'Draft' : 'Public'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {pickedAssets.map((asset, idx) => {
          const isVideo = asset.type === 'video' || (asset.mimeType || '').startsWith('video/');
          return (
            <View key={`${asset.uri}-${idx}`} style={styles.mediaPreviewWrap}>
              {isVideo ? (
                <View style={[styles.mediaPreview, { justifyContent: 'center', alignItems: 'center', backgroundColor: ZuvoTheme.surfaceElevated, gap: 6 }]}>
                  <Ionicons name="videocam" size={32} color={ZuvoTheme.primary} />
                  <Text style={{ color: ZuvoTheme.secondary, fontSize: 12 }}>{asset.fileName || 'Selected Video'}</Text>
                </View>
              ) : (
                <Image source={{ uri: asset.uri }} style={styles.mediaPreview} />
              )}
              <TouchableOpacity
                style={styles.removeMediaBtn}
                onPress={() => setPickedAssets((prev) => prev.filter((_, i) => i !== idx))}
              >
                <Ionicons name="close" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          );
        })}

        {!previewMode ? (
          <>
            <TextInput
              style={styles.titleInput}
              placeholder="Post title"
              placeholderTextColor={ZuvoTheme.muted}
              value={title}
              onChangeText={setTitle}
              maxLength={100}
              editable={!loading}
            />

            <TextInput
              style={styles.contentInput}
              placeholder="Write in Markdown..."
              placeholderTextColor={ZuvoTheme.muted}
              value={content}
              onChangeText={setContent}
              multiline
              textAlignVertical="top"
              editable={!loading}
            />

            <TextInput
              style={styles.tagsInput}
              placeholder="Tags (comma-separated, e.g. tech, ai, design)"
              placeholderTextColor={ZuvoTheme.muted}
              value={tags}
              onChangeText={setTags}
              autoCapitalize="none"
              editable={!loading}
            />
          </>
        ) : (
          <View style={styles.previewBox}>
            <Text style={styles.previewTitle}>{title || 'Untitled Post'}</Text>
            <Markdown content={content || '*Nothing to preview yet.*'} />
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ZuvoTheme.background },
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
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: ZuvoTheme.primary, fontSize: 17, fontWeight: '700' },
  publishBtn: {
    backgroundColor: ZuvoTheme.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    minWidth: 84,
    alignItems: 'center',
  },
  publishBtnText: { color: ZuvoTheme.primaryForeground, fontWeight: '700', fontSize: 14 },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: ZuvoTheme.border,
  },
  modeSwitch: { flexDirection: 'row', backgroundColor: ZuvoTheme.surfaceSubtle, borderRadius: 10, padding: 3 },
  modeBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8 },
  modeBtnActive: { backgroundColor: ZuvoTheme.surfaceElevated },
  modeText: { color: ZuvoTheme.secondary, fontSize: 13, fontWeight: '600' },
  modeTextActive: { color: ZuvoTheme.primary },
  toolbarRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toolIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
  },
  draftPillActive: { backgroundColor: 'rgba(251, 202, 4, 0.15)', borderColor: '#FBCA04' },
  draftPillText: { color: ZuvoTheme.secondary, fontSize: 12, fontWeight: '600' },
  draftPillTextActive: { color: '#FBCA04' },
  form: { padding: 20, gap: 16, paddingBottom: 40 },
  mediaPreviewWrap: { position: 'relative', borderRadius: 14, overflow: 'hidden' },
  mediaPreview: { width: '100%', height: 200, borderRadius: 14, backgroundColor: ZuvoTheme.surfaceSubtle },
  removeMediaBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleInput: {
    color: ZuvoTheme.primary,
    fontSize: 22,
    fontWeight: 'bold',
    borderBottomWidth: 1,
    borderBottomColor: ZuvoTheme.border,
    paddingBottom: 12,
  },
  contentInput: {
    color: ZuvoTheme.accent,
    fontSize: 16,
    lineHeight: 24,
    minHeight: 240,
  },
  tagsInput: {
    backgroundColor: ZuvoTheme.surface,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    color: ZuvoTheme.primary,
    fontSize: 14,
  },
  previewBox: { gap: 14 },
  previewTitle: { color: ZuvoTheme.primary, fontSize: 24, fontWeight: 'bold' },
});
