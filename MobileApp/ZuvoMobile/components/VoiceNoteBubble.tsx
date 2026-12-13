import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';

function formatSeconds(sec: number) {
  const clean = Math.max(0, Math.round(sec));
  const m = Math.floor(clean / 60);
  const s = clean % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function VoiceNoteBubble({
  url,
  durationSec = 0,
  waveform,
  textColor,
  isMine,
}: {
  url: string;
  durationSec?: number;
  waveform?: number[];
  textColor: string;
  isMine?: boolean;
}) {
  const player = useAudioPlayer({ uri: url });
  const status = useAudioPlayerStatus(player);
  const playing = Boolean(status?.playing);
  const duration = status?.duration && status.duration > 0 ? status.duration : durationSec;
  const progress = duration > 0 && status?.currentTime ? status.currentTime / duration : 0;

  const bars =
    waveform && waveform.length >= 6
      ? waveform.slice(0, 16)
      : [0.4, 0.75, 0.5, 0.9, 0.6, 0.45, 0.85, 0.55, 0.7, 0.35, 0.65, 0.5];

  const handleToggle = () => {
    if (playing) {
      player.pause();
    } else {
      if (status?.didJustFinish || (duration > 0 && (status?.currentTime || 0) >= duration - 0.1)) {
        player.seekTo(0);
      }
      player.play();
    }
  };

  return (
    <View style={styles.row}>
      <TouchableOpacity
        onPress={handleToggle}
        style={[
          styles.playBtn,
          { backgroundColor: isMine ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.16)' },
        ]}
      >
        <Ionicons name={playing ? 'pause' : 'play'} size={15} color={textColor} />
      </TouchableOpacity>
      <View style={styles.bars}>
        {bars.map((v, i) => (
          <View
            key={i}
            style={[
              styles.bar,
              {
                height: Math.max(5, Math.round(v * 20)),
                backgroundColor: textColor,
                opacity: i / bars.length <= progress ? 0.95 : 0.32,
              },
            ]}
          />
        ))}
      </View>
      <Text style={[styles.duration, { color: textColor }]}>{formatSeconds(duration)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 165, paddingVertical: 2 },
  playBtn: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  bars: { flexDirection: 'row', alignItems: 'center', gap: 2.5, flex: 1, height: 22 },
  bar: { flex: 1, borderRadius: 2 },
  duration: { fontSize: 11, fontWeight: '600', opacity: 0.85 },
});
