import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CHAT_QUICK_REACTIONS, CHAT_THEME_PRESETS, ChatTheme } from '@/constants/chatThemes';

interface ChatThemeModalProps {
  visible: boolean;
  currentTheme: ChatTheme;
  onClose: () => void;
  onSelect: (patch: Partial<ChatTheme>) => void;
}

export function ChatThemeModal({ visible, currentTheme, onClose, onSelect }: ChatThemeModalProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Chat Theme &amp; Quick Reaction</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color="#FAFAFA" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.grid}>
              {CHAT_THEME_PRESETS.map((preset) => {
                const active = currentTheme.presetId === preset.presetId;
                return (
                  <TouchableOpacity
                    key={preset.presetId}
                    onPress={() => onSelect(preset)}
                    style={[styles.card, active && styles.cardActive]}
                  >
                    <View style={[styles.preview, { backgroundColor: preset.wallpaperValue }]}>
                      <View style={[styles.bubbleSample, { backgroundColor: preset.receiverBubbleColor, alignSelf: 'flex-start' }]} />
                      <View style={[styles.bubbleSample, { backgroundColor: preset.senderBubbleColor, alignSelf: 'flex-end' }]} />
                    </View>
                    <View style={styles.cardFooter}>
                      <Text style={styles.presetName}>{preset.name}</Text>
                      <Text>{preset.quickEmoji}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.subTitle}>Quick Reaction</Text>
            <View style={styles.emojiRow}>
              {CHAT_QUICK_REACTIONS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  onPress={() => onSelect({ ...currentTheme, quickEmoji: emoji })}
                  style={[
                    styles.emojiBtn,
                    currentTheme.quickEmoji === emoji && styles.emojiBtnActive,
                  ]}
                >
                  <Text style={{ fontSize: 18 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              onPress={() => onSelect(CHAT_THEME_PRESETS[0])}
              style={styles.resetBtn}
            >
              <Text style={styles.resetText}>Reset to Default Noir</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#111113',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    maxHeight: '78%',
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: { color: '#FAFAFA', fontSize: 16, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' },
  card: {
    width: '48%',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  cardActive: { borderColor: '#10B981', backgroundColor: 'rgba(16,185,129,0.12)' },
  preview: {
    height: 48,
    borderRadius: 10,
    padding: 8,
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  bubbleSample: { width: 32, height: 10, borderRadius: 5 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  presetName: { color: '#FAFAFA', fontSize: 12, fontWeight: '600' },
  subTitle: { color: '#A1A1AA', fontSize: 12, fontWeight: '600', marginTop: 16, marginBottom: 8 },
  emojiRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  emojiBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  emojiBtnActive: { borderColor: '#10B981', backgroundColor: 'rgba(16,185,129,0.16)' },
  resetBtn: { alignItems: 'center', paddingVertical: 12 },
  resetText: { color: '#A1A1AA', fontSize: 12, fontWeight: '600' },
});
