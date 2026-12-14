import React, { useCallback, useEffect, useState } from 'react';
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
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { ZuvoTheme } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';

export default function ListingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();
  const { user } = useAuth();

  const [listing, setListing] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState('');
  const [note, setNote] = useState('');

  const viewerId = String(user?.id || (user as any)?._id || '');

  const loadListing = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await api.get(`/api/v1/marketplace/${id}`);
      const d = res.data?.data;
      setListing(d);
      if (d?.pricing?.amount !== undefined) setOfferAmount(String(d.pricing.amount));
    } catch {
      setListing(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadListing();
  }, [loadListing]);

  const isSeller = Boolean(viewerId && listing?.sellerId?.toString() === viewerId);

  const handleSendOffer = async () => {
    try {
      const res = await api.post(`/api/v1/marketplace/${listing._id}/offers`, {
        amount: Number(offerAmount),
        note,
      });
      if (res.data?.success) {
        setOfferOpen(false);
        Alert.alert('Sent', 'Your offer card was sent in Zuvo Chat.');
        router.push('/messages' as Href);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to send offer.');
    }
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={ZuvoTheme.primary} />
      </View>
    );
  }

  if (!listing) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Text style={{ color: ZuvoTheme.secondary }}>Listing not found.</Text>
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
        <Text style={[styles.topTitle, { color: theme.primary }]} numberOfLines={1}>{listing.title}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.tag}>{listing.listingType.toUpperCase()} · {listing.availability.toUpperCase()}</Text>
          <Text style={styles.title}>{listing.title}</Text>
          <Text style={styles.price}>{listing.pricing?.currency} {listing.pricing?.amount}</Text>
          <Text style={styles.sub}>{listing.location?.label || listing.location?.city || 'Local Pickup'}</Text>
          <Text style={styles.body}>{listing.description}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionHeader}>SELLER</Text>
          <Text style={styles.body}>{listing.seller?.name || 'Zuvo Seller'}</Text>
          {listing.sellerStats?.avgRating ? (
            <Text style={styles.tag}>★ {listing.sellerStats.avgRating} ({listing.sellerStats.reviewsCount} reviews)</Text>
          ) : null}
        </View>

        {!isSeller && listing.availability === 'active' ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity
              style={[styles.btn, { flex: 1, backgroundColor: ZuvoTheme.surface }]}
              onPress={async () => {
                await api.post(`/api/v1/marketplace/${listing._id}/chat`).catch(() => null);
                router.push('/messages' as Href);
              }}
            >
              <Text style={styles.btnText}>Chat Seller</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, { flex: 1, backgroundColor: '#10B981' }]} onPress={() => setOfferOpen(true)}>
              <Text style={[styles.btnText, { color: '#000' }]}>
                {listing.listingType === 'sell' ? 'Make Offer' : 'Book'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={offerOpen} animationType="slide" transparent onRequestClose={() => setOfferOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.title}>Make Offer</Text>
            <TextInput style={styles.input} value={offerAmount} onChangeText={setOfferAmount} keyboardType="numeric" placeholder="Offer Amount" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={note} onChangeText={setNote} placeholder="Optional note..." placeholderTextColor={ZuvoTheme.muted} />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity style={styles.btn} onPress={() => setOfferOpen(false)}>
                <Text style={styles.btnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, { backgroundColor: '#10B981' }]} onPress={handleSendOffer}>
                <Text style={[styles.btnText, { color: '#000' }]}>Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { fontSize: 16, fontWeight: '700', flex: 1, marginHorizontal: 12 },
  content: { padding: 18, gap: 12 },
  card: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 16, padding: 16, gap: 6 },
  tag: { color: '#FBBF24', fontSize: 11, fontWeight: '800' },
  title: { color: ZuvoTheme.primary, fontSize: 20, fontWeight: '800' },
  price: { color: '#34D399', fontSize: 18, fontWeight: '800' },
  sub: { color: ZuvoTheme.secondary, fontSize: 12 },
  body: { color: ZuvoTheme.primary, fontSize: 14, marginTop: 4 },
  sectionHeader: { color: ZuvoTheme.muted, fontSize: 11, fontWeight: '700' },
  btn: { paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: ZuvoTheme.border },
  btnText: { color: ZuvoTheme.primary, fontSize: 13, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: ZuvoTheme.surface, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: ZuvoTheme.border, gap: 10 },
  input: { backgroundColor: ZuvoTheme.surfaceElevated, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, color: ZuvoTheme.primary, fontSize: 13 },
});
