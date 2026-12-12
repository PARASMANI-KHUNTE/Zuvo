import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../utils/api';
import { ZuvoTheme } from '@/constants/theme';

export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'hate_speech'
  | 'misinformation'
  | 'nsfw'
  | 'other';

export const REPORT_REASONS: { value: ReportReason; label: string; description: string }[] = [
  { value: 'spam', label: 'Spam or misleading', description: 'Unsolicited promotion, repetitive links, or scam' },
  { value: 'harassment', label: 'Harassment or abuse', description: 'Targeted insults, bullying, or intimidation' },
  { value: 'hate_speech', label: 'Hate speech', description: 'Attacks based on protected characteristics' },
  { value: 'misinformation', label: 'Misinformation', description: 'Verifiably false or harmful claims' },
  { value: 'nsfw', label: 'NSFW or graphic', description: 'Adult, explicit, or violent imagery' },
  { value: 'other', label: 'Other', description: 'Something else that violates community rules' },
];

interface ReportModalProps {
  visible: boolean;
  targetType: 'post' | 'comment' | 'user';
  targetId: string | null;
  onClose: () => void;
  onSubmitted?: () => void;
}

export function ReportModal({ visible, targetType, targetId, onClose, onSubmitted }: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!targetId || submitting) return;
    setSubmitting(true);
    try {
      await api.post('/api/v1/interactions/report', {
        targetType,
        targetId,
        reason,
        details: details.trim(),
      });
      Alert.alert('Reported', 'Thank you. Moderators will review this report.');
      setDetails('');
      setReason('spam');
      onSubmitted?.();
      onClose();
    } catch (err: any) {
      Alert.alert('Report Failed', err?.response?.data?.message || 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible && Boolean(targetId)} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="flag" size={18} color={ZuvoTheme.danger} />
              <Text style={styles.title}>Report {targetType}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
              <Ionicons name="close" size={22} color={ZuvoTheme.secondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 8 }}>
            {REPORT_REASONS.map((item) => {
              const selected = reason === item.value;
              return (
                <TouchableOpacity
                  key={item.value}
                  style={[styles.option, selected && styles.optionActive]}
                  onPress={() => setReason(item.value)}
                >
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={selected ? ZuvoTheme.primary : ZuvoTheme.muted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionLabel}>{item.label}</Text>
                    <Text style={styles.optionDesc}>{item.description}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={styles.detailsLabel}>Additional details (optional)</Text>
          <TextInput
            style={styles.detailsInput}
            value={details}
            onChangeText={setDetails}
            maxLength={500}
            multiline
            placeholder="Share helpful context..."
            placeholderTextColor={ZuvoTheme.muted}
          />

          <View style={styles.footer}>
            <TouchableOpacity onPress={onClose} style={styles.cancelBtn} disabled={submitting}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleSubmit} style={styles.submitBtn} disabled={submitting}>
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.submitText}>Submit Report</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: ZuvoTheme.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    padding: 20,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  title: {
    color: ZuvoTheme.primary,
    fontSize: 16,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    backgroundColor: ZuvoTheme.surfaceSubtle,
  },
  optionActive: {
    borderColor: ZuvoTheme.primary,
    backgroundColor: ZuvoTheme.surfaceElevated,
  },
  optionLabel: {
    color: ZuvoTheme.primary,
    fontSize: 13,
    fontWeight: '600',
  },
  optionDesc: {
    color: ZuvoTheme.secondary,
    fontSize: 11,
    marginTop: 2,
  },
  detailsLabel: {
    color: ZuvoTheme.secondary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  detailsInput: {
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    borderRadius: 12,
    padding: 12,
    minHeight: 70,
    color: ZuvoTheme.primary,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: ZuvoTheme.surfaceSubtle,
  },
  cancelText: {
    color: ZuvoTheme.secondary,
    fontWeight: '600',
    fontSize: 13,
  },
  submitBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: ZuvoTheme.danger,
  },
  submitText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
});
