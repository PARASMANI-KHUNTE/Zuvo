import React, { useCallback, useEffect, useState } from 'react';
import { Image, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useToast } from '../context/ToastContext';
import { safeImageUri } from '../utils/media';

interface NoteItem {
  _id: string;
  content: string;
  musicTitle?: string;
  isOwn?: boolean;
  author?: { _id?: string; name?: string; username?: string; avatar?: string };
}

export function NotesStrip() {
  const { user } = useAuth();
  const { isModuleEnabled } = useWorkspace();
  const { showToast } = useToast();

  const enabled = isModuleEnabled('notes');
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [content, setContent] = useState('');
  const [musicTitle, setMusicTitle] = useState('');

  const fetchNotes = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await api.get('/api/v1/chat/notes');
      if (res.data?.success) setNotes(Array.isArray(res.data.data) ? res.data.data : []);
    } catch {
      // silent
    }
  }, [enabled]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  const myNote = notes.find((n) => n.isOwn);

  const handleSave = async () => {
    const clean = content.trim();
    if (!clean || clean.length > 60) {
      showToast('Note must be 1-60 characters', 'error');
      return;
    }
    try {
      await api.post('/api/v1/chat/notes', { content: clean, musicTitle: musicTitle.trim() });
      setModalOpen(false);
      showToast('24h Note posted!', 'success');
      fetchNotes();
    } catch {
      showToast('Could not post note', 'error');
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete('/api/v1/chat/notes');
      setModalOpen(false);
      setContent('');
      setMusicTitle('');
      showToast('Note cleared', 'info');
      fetchNotes();
    } catch {
      showToast('Failed to delete note', 'error');
    }
  };

  if (!enabled) return null;

  return (
    <>
      <View style={styles.strip}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}>
          <TouchableOpacity
            style={styles.bubbleWrap}
            onPress={() => {
              setContent(myNote?.content || '');
              setMusicTitle(myNote?.musicTitle || '');
              setModalOpen(true);
            }}
          >
            <View style={styles.avatarBox}>
              {safeImageUri(user?.avatar) ? (
                <Image source={{ uri: safeImageUri(user?.avatar)! }} style={styles.avatarImg} />
              ) : (
                <Ionicons name="person" size={20} color="#A1A1AA" />
              )}
              <View style={styles.addDot}>
                <Ionicons name="add" size={11} color="#09090B" />
              </View>
            </View>
            <View style={styles.pill}>
              <Text numberOfLines={1} style={styles.pillText}>{myNote ? myNote.content : 'Add note'}</Text>
            </View>
          </TouchableOpacity>

          {notes.filter((n) => !n.isOwn).map((n) => (
            <View key={n._id} style={styles.bubbleWrap}>
              <View style={[styles.avatarBox, { borderColor: '#10B981' }]}>
                {safeImageUri(n.author?.avatar) ? (
                  <Image source={{ uri: safeImageUri(n.author?.avatar)! }} style={styles.avatarImg} />
                ) : (
                  <Text style={{ color: '#FAFAFA', fontWeight: '700' }}>
                    {(n.author?.name || n.author?.username || 'Z').charAt(0).toUpperCase()}
                  </Text>
                )}
              </View>
              <View style={[styles.pill, { backgroundColor: 'rgba(16,185,129,0.18)' }]}>
                <Text numberOfLines={1} style={styles.pillText}>{n.content}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      </View>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>24h Inbox Note</Text>
            <TextInput
              style={styles.input}
              maxLength={60}
              placeholder="Share a short status (max 60 chars)..."
              placeholderTextColor="#71717A"
              value={content}
              onChangeText={setContent}
            />
            <TextInput
              style={styles.input}
              maxLength={60}
              placeholder="Optional track / vibe..."
              placeholderTextColor="#71717A"
              value={musicTitle}
              onChangeText={setMusicTitle}
            />
            <View style={styles.rowBetween}>
              {myNote ? (
                <TouchableOpacity onPress={handleDelete}>
                  <Text style={{ color: '#EF4444', fontSize: 12, fontWeight: '600' }}>Clear Note</Text>
                </TouchableOpacity>
              ) : <View />}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity onPress={() => setModalOpen(false)}>
                  <Text style={{ color: '#A1A1AA', fontSize: 13, fontWeight: '600', paddingVertical: 8 }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
                  <Text style={{ color: '#09090B', fontSize: 13, fontWeight: '700' }}>Share</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  strip: { paddingVertical: 12, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  bubbleWrap: { width: 68, alignItems: 'center', gap: 4 },
  avatarBox: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', backgroundColor: '#18181B' },
  avatarImg: { width: '100%', height: '100%', borderRadius: 24 },
  addDot: { position: 'absolute', bottom: -2, right: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  pill: { backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 8, maxWidth: 68 },
  pillText: { color: '#FAFAFA', fontSize: 10 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#111113', borderRadius: 18, padding: 18, gap: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  modalTitle: { color: '#FAFAFA', fontSize: 15, fontWeight: '700' },
  input: { backgroundColor: '#09090B', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: '#FAFAFA', fontSize: 13 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  saveBtn: { backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
});
