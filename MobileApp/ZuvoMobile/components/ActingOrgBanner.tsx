import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Href, useRouter } from 'expo-router';
import {
  ActiveOrgContextState,
  getActiveOrgContext,
  setActiveOrgContext,
  subscribeOrgContext,
} from '../utils/api';

export function useActingOrg(): ActiveOrgContextState {
  const [state, setState] = useState<ActiveOrgContextState>(() => getActiveOrgContext());
  useEffect(() => subscribeOrgContext(() => setState({ ...getActiveOrgContext() })), []);
  return state;
}

export function ActingOrgBanner() {
  const router = useRouter();
  const actingOrg = useActingOrg();

  if (!actingOrg.orgId) return null;

  return (
    <View style={styles.banner}>
      <View style={styles.left}>
        <View style={styles.iconBox}>
          <Ionicons name="business" size={16} color="#38BDF8" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            Acting as {actingOrg.orgName} {actingOrg.role ? `(${actingOrg.role})` : ''}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            Posts &amp; listings publish under this organization
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        {actingOrg.slug ? (
          <TouchableOpacity
            onPress={() => router.push(`/org/${actingOrg.slug}` as Href)}
            style={styles.studioBtn}
          >
            <Text style={styles.studioText}>Studio</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          onPress={() => setActiveOrgContext(null, null)}
          style={styles.resetBtn}
        >
          <Text style={styles.resetText}>Personal</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(14, 165, 233, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.4)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  left: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: '#F0F9FF', fontSize: 12, fontWeight: '700' },
  sub: { color: '#94A3B8', fontSize: 10, marginTop: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  studioBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  studioText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  resetBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#38BDF8',
  },
  resetText: { color: '#082F49', fontSize: 11, fontWeight: '800' },
});
