import React, { useEffect, useState } from 'react';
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import api from '../../../utils/api';
import Markdown from '../../../components/markdown';
import { ZuvoTheme } from '@/constants/theme';

export default function EditPostScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const postId = Array.isArray(id) ? id[0] : id;

  const [postType, setPostType] = useState<string>('article');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');
  const [status, setStatus] = useState<'published' | 'draft'>('published');
  const [existingMedia, setExistingMedia] = useState<any[]>([]);
  const [pickedAssets, setPickedAssets] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [previewMode, setPreviewMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!postId) return;
    const loadPost = async () => {
      try {
        const res = await api.get(`/api/v1/blogs/${postId}`);
        const post = res.data?.data;
        if (post) {
          setPostType(post.postType || 'article');
          setTitle(post.title || '');
          setContent(post.content || '');
          setStatus(post.status === 'draft' ? 'draft' : 'published');
          setTags(Array.isArray(post.tags) ? post.tags.join(', ') : '');
          setExistingMedia(Array.isArray(post.media) ? post.media : []);
        }
      } catch (err: any) {
        Alert.alert('Error', err.response?.data?.message || 'Failed to load post.');
        router.back();
      } finally {
        setLoading(false);
      }
    };
    loadPost();
  }, [postId, router]);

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

  const handleSave = async () => {
    if ((postType === 'article' && !title.trim()) || !content.trim() || !postId) {
      Alert.alert('Missing details', postType === 'article' ? 'Title and body are required.' : 'Body content is required.');
      return;
    }

    setSaving(true);
    try {
      const uploadedMedia: any[] = [];
      for (let i = 0; i < pickedAssets.length; i++) {
        const asset = pickedAssets[i];
        const isVideo = asset.type === 'video' || (asset.mimeType || '').startsWith('video/');
        const ext = isVideo ? 'mp4' : 'jpg';
        const mimeType = asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
        const filename = asset.fileName || `upload-${Date.now()}-${i}.${ext}`;
        const formData = new FormData();
        formData.append('file', { uri: asset.uri, name: filename, type: mimeType } as any);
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

      await api.put(`/api/v1/blogs/${postId}`, {
        title: title.trim(),
        content: content.trim(),
        tags: tagList,
        status,
        media: [...existingMedia, ...uploadedMedia],
      });

      Alert.alert('Saved', 'Post updated successfully.');
      router.back();
    } catch (err: any) {
      Alert.alert('Update Failed', err.response?.data?.message || 'Could not update post.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={ZuvoTheme.primary} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} disabled={saving} style={styles.headerBtn}>
          <Ionicons name="arrow-back" size={20} color={ZuvoTheme.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Post</Text>
        <TouchableOpacity onPress={handleSave} disabled={saving} style={styles.saveBtn}>
          {saving ? (
            <ActivityIndicator size="small" color={ZuvoTheme.primaryForeground} />
          ) : (
            <Text style={styles.saveBtnText}>Save</Text>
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity style={styles.toolIconBtn} onPress={handlePickMedia} disabled={saving}>
            <Ionicons name="image-outline" size={20} color={ZuvoTheme.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={{
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 12,
              backgroundColor: status === 'draft' ? '#78350F' : ZuvoTheme.surfaceElevated,
            }}
            onPress={() => setStatus((s) => (s === 'published' ? 'draft' : 'published'))}
            disabled={saving}>
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '600' }}>
              {status === 'draft' ? 'Draft' : 'Public'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        {existingMedia.map((m, idx) =>
          m.url ? (
            <View key={m.publicId || idx} style={styles.mediaPreviewWrap}>
              <Image source={{ uri: m.url }} style={styles.mediaPreview} />
              <TouchableOpacity
                style={styles.removeMediaBtn}
                onPress={() => setExistingMedia((prev) => prev.filter((_, i) => i !== idx))}>
                <Ionicons name="close" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          ) : null
        )}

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
                onPress={() => setPickedAssets((prev) => prev.filter((_, i) => i !== idx))}>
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
            />
            <TextInput
              style={styles.contentInput}
              placeholder="Write in Markdown..."
              placeholderTextColor={ZuvoTheme.muted}
              value={content}
              onChangeText={setContent}
              multiline
              textAlignVertical="top"
            />
            <TextInput
              style={styles.tagsInput}
              placeholder="Tags (comma-separated)"
              placeholderTextColor={ZuvoTheme.muted}
              value={tags}
              onChangeText={setTags}
              autoCapitalize="none"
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
  center: { flex: 1, backgroundColor: ZuvoTheme.background, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 56,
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
  saveBtn: {
    backgroundColor: ZuvoTheme.primary,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 20,
    minWidth: 76,
    alignItems: 'center',
  },
  saveBtnText: { color: ZuvoTheme.primaryForeground, fontWeight: '700', fontSize: 14 },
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
  toolIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: ZuvoTheme.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  contentInput: { color: ZuvoTheme.accent, fontSize: 16, lineHeight: 24, minHeight: 240 },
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
