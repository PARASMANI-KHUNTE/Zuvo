import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Href, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { ZuvoTheme } from '@/constants/theme';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, refreshUser, logout } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [location, setLocation] = useState(user?.location || '');
  const [website, setWebsite] = useState(user?.website || '');
  const [isPrivate, setIsPrivate] = useState(Boolean(user?.isPrivate));
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await api.put('/api/v1/auth/profile', {
        name: name.trim(),
        bio: bio.trim(),
        location: location.trim(),
        website: website.trim(),
      });
      await refreshUser();
      Alert.alert('Saved', 'Your profile has been updated.');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTogglePrivacy = async (val: boolean) => {
    setIsPrivate(val);
    try {
      await api.put('/api/v1/auth/profile', { isPrivate: val });
      await refreshUser();
    } catch {
      setIsPrivate(!val);
      Alert.alert('Error', 'Could not update privacy setting.');
    }
  };

  const handleChangePassword = async () => {
    if (!currentPassword || newPassword.length < 8) {
      Alert.alert('Invalid Password', 'Enter your current password and a new password (min 8 chars).');
      return;
    }
    setSavingPassword(true);
    try {
      await api.put('/api/v1/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      Alert.alert('Updated', 'Your password has been changed.');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Your account will be scheduled for deletion. Are you sure?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete('/api/v1/auth/profile');
              await logout();
              router.replace('/auth/login' as Href);
            } catch (err: any) {
              Alert.alert('Error', err.response?.data?.message || 'Failed to delete account.');
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={ZuvoTheme.primary} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Settings</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Edit Profile</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Display Name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholderTextColor={ZuvoTheme.muted} />

          <Text style={styles.label}>Bio</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            multiline
            value={bio}
            onChangeText={setBio}
            placeholder="Tell people about yourself..."
            placeholderTextColor={ZuvoTheme.muted}
          />

          <Text style={styles.label}>Location</Text>
          <TextInput
            style={styles.input}
            value={location}
            onChangeText={setLocation}
            placeholder="City, Country"
            placeholderTextColor={ZuvoTheme.muted}
          />

          <Text style={styles.label}>Website</Text>
          <TextInput
            style={styles.input}
            value={website}
            onChangeText={setWebsite}
            autoCapitalize="none"
            placeholder="https://..."
            placeholderTextColor={ZuvoTheme.muted}
          />

          <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveProfile} disabled={savingProfile}>
            {savingProfile ? (
              <ActivityIndicator color={ZuvoTheme.primaryForeground} />
            ) : (
              <Text style={styles.primaryBtnText}>Save Profile</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>Privacy</Text>
        <View style={[styles.card, styles.rowBetween]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={styles.rowTitle}>Private Account</Text>
            <Text style={styles.rowSub}>Require approval before others can follow you.</Text>
          </View>
          <Switch
            value={isPrivate}
            onValueChange={handleTogglePrivacy}
            trackColor={{ false: ZuvoTheme.surfaceElevated, true: ZuvoTheme.primary }}
            thumbColor={isPrivate ? ZuvoTheme.primaryForeground : ZuvoTheme.secondary}
          />
        </View>

        <Text style={styles.sectionTitle}>Change Password</Text>
        <View style={styles.card}>
          <TextInput
            style={styles.input}
            placeholder="Current Password"
            placeholderTextColor={ZuvoTheme.muted}
            secureTextEntry
            value={currentPassword}
            onChangeText={setCurrentPassword}
          />
          <TextInput
            style={styles.input}
            placeholder="New Password (min 8 chars)"
            placeholderTextColor={ZuvoTheme.muted}
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
          />
          <TouchableOpacity style={styles.outlineBtn} onPress={handleChangePassword} disabled={savingPassword}>
            {savingPassword ? (
              <ActivityIndicator color={ZuvoTheme.primary} />
            ) : (
              <Text style={styles.outlineBtnText}>Update Password</Text>
            )}
          </TouchableOpacity>
        </View>

        {user?.role === 'admin' && (
          <>
            <Text style={styles.sectionTitle}>Administration</Text>
            <TouchableOpacity style={styles.outlineBtn} onPress={() => router.push('/admin' as Href)}>
              <Text style={styles.outlineBtnText}>Open Admin Console</Text>
            </TouchableOpacity>
          </>
        )}

        <Text style={styles.sectionTitle}>Danger Zone</Text>
        <TouchableOpacity style={styles.dangerBtn} onPress={handleDeleteAccount}>
          <Ionicons name="trash-outline" size={18} color={ZuvoTheme.danger} />
          <Text style={styles.dangerBtnText}>Delete Account</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ZuvoTheme.background, paddingTop: 52 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  topTitle: { color: ZuvoTheme.primary, fontSize: 18, fontWeight: 'bold' },
  content: { padding: 20, paddingBottom: 48 },
  sectionTitle: { color: ZuvoTheme.primary, fontSize: 16, fontWeight: '700', marginTop: 18, marginBottom: 10 },
  card: {
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    gap: 10,
  },
  label: { color: ZuvoTheme.secondary, fontSize: 12, fontWeight: '600', textTransform: 'uppercase' },
  input: {
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    paddingHorizontal: 14,
    height: 46,
    color: ZuvoTheme.primary,
    fontSize: 15,
  },
  textArea: { height: 86, paddingTop: 12, textAlignVertical: 'top' },
  primaryBtn: {
    backgroundColor: ZuvoTheme.primary,
    height: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: ZuvoTheme.primaryForeground, fontWeight: '700', fontSize: 15 },
  outlineBtn: {
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    height: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: { color: ZuvoTheme.primary, fontWeight: '600', fontSize: 15 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowTitle: { color: ZuvoTheme.primary, fontSize: 15, fontWeight: '600' },
  rowSub: { color: ZuvoTheme.secondary, fontSize: 13, marginTop: 2 },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(239,68,68,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.3)',
  },
  dangerBtnText: { color: ZuvoTheme.danger, fontWeight: '700', fontSize: 15 },
});
