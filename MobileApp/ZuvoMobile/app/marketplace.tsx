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
import { Href, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../utils/api';
import { ZuvoTheme } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';

export default function MarketplaceScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();

  const [listings, setListings] = useState<any[]>([]);
  const [listingType, setListingType] = useState<'' | 'sell' | 'rent' | 'service'>('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [newType, setNewType] = useState<'sell' | 'rent' | 'service'>('sell');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('electronics');
  const [amount, setAmount] = useState('');
  const [city, setCity] = useState('');

  const loadListings = useCallback(async (query = q, type = listingType) => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (type) params.set('listingType', type);
      if (query.trim()) params.set('q', query.trim());
      const res = await api.get(`/api/v1/marketplace?${params.toString()}`);
      setListings(res.data?.data || []);
    } catch (err: any) {
      setLoadError(err?.response?.data?.message || 'Failed to load listings.');
    } finally {
      setLoading(false);
    }
  }, [q, listingType]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const handleCreate = async () => {
    if (!title.trim() || !description.trim()) return;
    try {
      const res = await api.post('/api/v1/marketplace', {
        listingType: newType,
        title: title.trim(),
        description: description.trim(),
        category: category.trim() || 'general',
        pricing: { amount: Number(amount) || 0, currency: 'USD', billingUnit: newType === 'sell' ? 'one_time' : 'day' },
        ...(city.trim() ? { location: { city: city.trim() } } : {}),
      });
      if (res.data?.success) {
        setCreateOpen(false);
        setTitle('');
        setDescription('');
        router.push(`/marketplace/${res.data.data._id}` as Href);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not create listing.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <View style={[styles.topBar, { borderColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.primary} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: theme.primary }]}>Marketplace</Text>
        <TouchableOpacity onPress={() => setCreateOpen(true)}>
          <Ionicons name="add-circle-outline" size={24} color="#FBBF24" />
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 48 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 18, paddingTop: 10 }}>
        {(['', 'sell', 'rent', 'service'] as const).map((t) => (
          <TouchableOpacity
            key={t || 'all'}
            style={[styles.pill, listingType === t && styles.pillActive]}
            onPress={() => {
              setListingType(t);
              loadListings(q, t);
            }}
          >
            <Text style={[styles.pillText, listingType === t && { color: '#000' }]}>{(t || 'ALL').toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <TextInput
        style={styles.search}
        value={q}
        onChangeText={(txt) => {
          setQ(txt);
          loadListings(txt, listingType);
        }}
        placeholder="Search listings (e.g. 2BHK furnished)..."
        placeholderTextColor={ZuvoTheme.muted}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {loading ? (
          <ActivityIndicator color={theme.primary} style={{ marginTop: 24 }} />
        ) : loadError ? (
          <View style={{ alignItems: 'center', marginTop: 24, gap: 10 }}>
            <Text style={[styles.empty, { marginTop: 0 }]}>{loadError}</Text>
            <TouchableOpacity style={styles.pillActive} onPress={() => loadListings(q, listingType)}>
              <Text style={[styles.pillText, { color: '#000' }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : listings.length === 0 ? (
          <Text style={styles.empty}>No listings yet. Tap + to post one.</Text>
        ) : (
          listings.map((item) => (
            <TouchableOpacity key={item._id} style={styles.card} onPress={() => router.push(`/marketplace/${item._id}` as Href)}>
              <Text style={styles.tag}>{item.listingType.toUpperCase()} · {item.category}</Text>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.sub} numberOfLines={2}>{item.description}</Text>
              <Text style={styles.price}>{item.pricing?.currency || 'USD'} {item.pricing?.amount} · {item.location?.city || 'Local'}</Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      <Modal visible={createOpen} animationType="slide" transparent onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.title}>Post Listing</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['sell', 'rent', 'service'] as const).map((t) => (
                <TouchableOpacity key={t} style={[styles.pill, newType === t && styles.pillActive]} onPress={() => setNewType(t)}>
                  <Text style={[styles.pillText, newType === t && { color: '#000' }]}>{t.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="Title *" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={description} onChangeText={setDescription} placeholder="Description *" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={category} onChangeText={setCategory} placeholder="Category" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="numeric" placeholder="Price *" placeholderTextColor={ZuvoTheme.muted} />
            <TextInput style={styles.input} value={city} onChangeText={setCity} placeholder="City" placeholderTextColor={ZuvoTheme.muted} />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity style={styles.pill} onPress={() => setCreateOpen(false)}>
                <Text style={styles.pillText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.pill, styles.pillActive]} onPress={handleCreate}>
                <Text style={[styles.pillText, { color: '#000' }]}>Publish</Text>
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
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { fontSize: 17, fontWeight: '700' },
  pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border },
  pillActive: { backgroundColor: '#FBBF24', borderColor: '#FBBF24' },
  pillText: { color: ZuvoTheme.secondary, fontSize: 11, fontWeight: '700' },
  search: { marginHorizontal: 18, marginTop: 10, backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: ZuvoTheme.primary, fontSize: 13 },
  content: { padding: 18, gap: 10 },
  card: { backgroundColor: ZuvoTheme.surface, borderWidth: 1, borderColor: 'rgba(251,191,36,0.28)', borderRadius: 14, padding: 14, gap: 5 },
  tag: { color: '#FBBF24', fontSize: 10, fontWeight: '800' },
  title: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: '800' },
  sub: { color: ZuvoTheme.secondary, fontSize: 12 },
  price: { color: '#34D399', fontSize: 13, fontWeight: '700', marginTop: 4 },
  empty: { color: ZuvoTheme.muted, fontSize: 13, textAlign: 'center', marginTop: 24 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: ZuvoTheme.surface, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: ZuvoTheme.border, gap: 8 },
  input: { backgroundColor: ZuvoTheme.surfaceElevated, borderWidth: 1, borderColor: ZuvoTheme.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, color: ZuvoTheme.primary, fontSize: 13 },
});
