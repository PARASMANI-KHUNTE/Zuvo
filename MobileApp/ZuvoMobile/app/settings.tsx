import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Href, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useZuvoTheme } from '../context/ThemeContext';
import { AppearanceSection } from '../components/AppearanceSection';
import { WorkspaceSection } from '../components/WorkspaceSection';
import { ZuvoTheme } from '@/constants/theme';
import { safeImageUri } from '../utils/media';

const PREF_LABELS: { key: 'email' | 'push' | 'in_app' | 'dm'; label: string; sub: string }[] = [
  { key: 'email', label: 'Email Notifications', sub: 'Important alerts and activity summaries.' },
  { key: 'push', label: 'Push Notifications', sub: 'Real-time updates on your device.' },
  { key: 'in_app', label: 'In-App Notifications', sub: 'Activity feed and badge updates.' },
  { key: 'dm', label: 'Direct Message Alerts', sub: 'Notify when someone sends a message.' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useZuvoTheme();
  const { user, refreshUser, logout } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [location, setLocation] = useState(user?.location || '');
  const [website, setWebsite] = useState(user?.website || '');
  const [twitter, setTwitter] = useState((user as any)?.socials?.twitter || '');
  const [instagram, setInstagram] = useState((user as any)?.socials?.instagram || '');
  const [github, setGithub] = useState((user as any)?.socials?.github || '');
  const [isPrivate, setIsPrivate] = useState(Boolean(user?.isPrivate));
  const [accountMode, setAccountMode] = useState<string>((user as any)?.accountMode || 'standard');
  const [careerHeadline, setCareerHeadline] = useState<string>((user as any)?.professionalProfile?.headline || '');
  const [careerAvailability, setCareerAvailability] = useState<string>((user as any)?.professionalProfile?.availability || 'none');
  const [careerSkillsText, setCareerSkillsText] = useState<string>(
    Array.isArray((user as any)?.professionalProfile?.skills)
      ? (user as any).professionalProfile.skills.map((s: any) => s.name).join(', ')
      : ''
  );
  const [careerResumeUrl, setCareerResumeUrl] = useState<string>((user as any)?.professionalProfile?.resumeUrl || '');
  const [savingCareer, setSavingCareer] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState<'avatar' | 'banner' | null>(null);

  const [prefs, setPrefs] = useState<Record<string, boolean>>({
    email: true,
    push: true,
    in_app: true,
    dm: true,
  });

  const [blockedList, setBlockedList] = useState<any[]>([]);
  const [loadingSafety, setLoadingSafety] = useState(true);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    api.get('/api/v1/notifications/preferences')
      .then((res) => {
        if (res.data?.data) setPrefs((prev) => ({ ...prev, ...res.data.data }));
      })
      .catch(() => {});

    api.get('/api/v1/interactions/blocked')
      .then((res) => setBlockedList(Array.isArray(res.data?.data) ? res.data.data : []))
      .catch(() => {})
      .finally(() => setLoadingSafety(false));
  }, []);

  const handleUploadImage = async (field: 'avatar' | 'banner') => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to upload images.');
      return;
    }
    const pick = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
    });
    if (pick.canceled || !pick.assets[0]) return;

    const asset = pick.assets[0];
    setUploadingMedia(field);
    try {
      const formData = new FormData();
      formData.append('file', {
        uri: asset.uri,
        name: asset.fileName || `${field}-${Date.now()}.jpg`,
        type: asset.mimeType || 'image/jpeg',
      } as any);
      const upRes = await api.post('/api/v1/media/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = upRes.data?.data?.url;
      if (url) {
        await api.put('/api/v1/auth/profile', { [field]: url });
        await refreshUser();
        Alert.alert('Updated', `${field === 'avatar' ? 'Profile photo' : 'Cover banner'} updated.`);
      }
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.response?.data?.message || 'Could not upload image.');
    } finally {
      setUploadingMedia(null);
    }
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await api.put('/api/v1/auth/profile', {
        name: name.trim(),
        username: username.trim().toLowerCase(),
        bio: bio.trim(),
        location: location.trim(),
        website: website.trim(),
        socials: {
          twitter: twitter.trim(),
          instagram: instagram.trim(),
          github: github.trim(),
        },
      });
      await refreshUser();
      Alert.alert('Saved', 'Your profile has been updated.');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveCareer = async () => {
    setSavingCareer(true);
    try {
      const existingSkills = Array.isArray((user as any)?.professionalProfile?.skills)
        ? (user as any).professionalProfile.skills
        : [];
      const countMap = new Map(existingSkills.map((s: any) => [String(s.name || '').toLowerCase(), s.endorsementsCount || 0]));
      const skills = careerSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 25)
        .map((name) => ({ name, endorsementsCount: Number(countMap.get(name.toLowerCase()) || 0) }));

      await api.put('/api/v1/auth/profile', {
        accountMode,
        professionalProfile: {
          ...((user as any)?.professionalProfile || {}),
          headline: careerHeadline.trim(),
          availability: careerAvailability,
          skills,
          resumeUrl: careerResumeUrl.trim(),
        },
      });
      await refreshUser();
      Alert.alert('Saved', 'Career profile updated.');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to save career profile.');
    } finally {
      setSavingCareer(false);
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

  const handleTogglePref = async (key: string) => {
    const next = !prefs[key];
    setPrefs((prev) => ({ ...prev, [key]: next }));
    try {
      await api.put('/api/v1/notifications/preferences', { [key]: next });
    } catch {
      setPrefs((prev) => ({ ...prev, [key]: !next }));
      Alert.alert('Error', 'Failed to update notification preference.');
    }
  };

  const handleUnblock = async (userId: string) => {
    try {
      await api.post('/api/v1/interactions/block', { userId });
      setBlockedList((prev) => prev.filter((item) => String(item.following) !== String(userId)));
    } catch {
      Alert.alert('Error', 'Could not unblock user.');
    }
  };

  const handleUnmute = async (userId: string) => {
    try {
      await api.post('/api/v1/interactions/mute', { userId });
      setBlockedList((prev) =>
        prev
          .map((item) => (String(item.following) === String(userId) ? { ...item, muted: false } : item))
          .filter((item) => item.status === 'blocked' || item.muted)
      );
    } catch {
      Alert.alert('Error', 'Could not unmute user.');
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

  const avatarUri = safeImageUri(user?.avatar);
  const bannerUri = safeImageUri(user?.banner);

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: Math.max(insets.top + 8, 24) }]}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <View style={[styles.topBar, { borderColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={theme.primary} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: theme.primary }]}>Settings</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <WorkspaceSection />
        <AppearanceSection />

        <Text style={[styles.sectionTitle, { color: theme.primary }]}>Profile Media</Text>
        <View style={styles.card}>
          <TouchableOpacity style={styles.bannerBox} onPress={() => handleUploadImage('banner')} disabled={uploadingMedia !== null}>
            {bannerUri ? (
              <Image source={{ uri: bannerUri }} style={{ width: '100%', height: '100%' }} />
            ) : (
              <View style={styles.bannerPlaceholder}>
                <Ionicons name="image-outline" size={22} color={ZuvoTheme.secondary} />
                <Text style={styles.rowSub}>{uploadingMedia === 'banner' ? 'Uploading...' : 'Change Cover'}</Text>
              </View>
            )}
          </TouchableOpacity>
          <View style={styles.avatarRow}>
            <TouchableOpacity style={styles.avatarBox} onPress={() => handleUploadImage('avatar')} disabled={uploadingMedia !== null}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={{ width: '100%', height: '100%' }} />
              ) : (
                <Text style={{ color: ZuvoTheme.primary, fontSize: 22, fontWeight: '700' }}>
                  {(user?.name || user?.username || 'Z').charAt(0).toUpperCase()}
                </Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={[styles.outlineBtn, { flex: 1, paddingHorizontal: 14 }]} onPress={() => handleUploadImage('avatar')} disabled={uploadingMedia !== null}>
              <Text style={styles.outlineBtnText}>{uploadingMedia === 'avatar' ? 'Uploading...' : 'Change Profile Photo'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Edit Profile</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Display Name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholderTextColor={ZuvoTheme.muted} />

          <Text style={styles.label}>Username</Text>
          <TextInput style={styles.input} value={username} onChangeText={setUsername} autoCapitalize="none" placeholderTextColor={ZuvoTheme.muted} />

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

          <Text style={styles.label}>Twitter / X</Text>
          <TextInput style={styles.input} value={twitter} onChangeText={setTwitter} autoCapitalize="none" placeholder="@handle" placeholderTextColor={ZuvoTheme.muted} />

          <Text style={styles.label}>Instagram</Text>
          <TextInput style={styles.input} value={instagram} onChangeText={setInstagram} autoCapitalize="none" placeholder="@handle" placeholderTextColor={ZuvoTheme.muted} />

          <Text style={styles.label}>GitHub</Text>
          <TextInput style={styles.input} value={github} onChangeText={setGithub} autoCapitalize="none" placeholder="username" placeholderTextColor={ZuvoTheme.muted} />

          <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveProfile} disabled={savingProfile}>
            {savingProfile ? (
              <ActivityIndicator color={ZuvoTheme.primaryForeground} />
            ) : (
              <Text style={styles.primaryBtnText}>Save Profile</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>Career &amp; Contributor Profile</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Account Mode</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            {(['standard', 'creator', 'contributor'] as const).map((mode) => (
              <TouchableOpacity
                key={mode}
                onPress={() => setAccountMode(mode)}
                style={{
                  flex: 1,
                  paddingVertical: 8,
                  borderRadius: 10,
                  alignItems: 'center',
                  backgroundColor: accountMode === mode ? ZuvoTheme.primary : ZuvoTheme.surfaceElevated,
                  borderWidth: 1,
                  borderColor: ZuvoTheme.border,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: accountMode === mode ? ZuvoTheme.primaryForeground : ZuvoTheme.secondary, textTransform: 'capitalize' }}>
                  {mode}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Availability</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
            {(['none', 'open_to_work', 'freelancing', 'hiring'] as const).map((avail) => (
              <TouchableOpacity
                key={avail}
                onPress={() => setCareerAvailability(avail)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 10,
                  backgroundColor: careerAvailability === avail ? '#10B981' : ZuvoTheme.surfaceElevated,
                  borderWidth: 1,
                  borderColor: ZuvoTheme.border,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: careerAvailability === avail ? '#000' : ZuvoTheme.secondary }}>
                  {avail.replace(/_/g, ' ').toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.label}>Professional Headline</Text>
          <TextInput style={styles.input} value={careerHeadline} onChangeText={setCareerHeadline} placeholder="Senior Full-Stack Engineer" placeholderTextColor={ZuvoTheme.muted} />

          <Text style={styles.label}>Skills (comma separated)</Text>
          <TextInput style={styles.input} value={careerSkillsText} onChangeText={setCareerSkillsText} placeholder="React Native, TypeScript, Node.js" placeholderTextColor={ZuvoTheme.muted} />

          <Text style={styles.label}>Resume / CV URL</Text>
          <TextInput style={styles.input} value={careerResumeUrl} onChangeText={setCareerResumeUrl} autoCapitalize="none" placeholder="https://..." placeholderTextColor={ZuvoTheme.muted} />

          <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveCareer} disabled={savingCareer}>
            {savingCareer ? <ActivityIndicator color={ZuvoTheme.primaryForeground} /> : <Text style={styles.primaryBtnText}>Save Career Profile</Text>}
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

        <Text style={styles.sectionTitle}>Notification Preferences</Text>
        <View style={styles.card}>
          {PREF_LABELS.map((item) => (
            <View key={item.key} style={styles.rowBetween}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={styles.rowTitle}>{item.label}</Text>
                <Text style={styles.rowSub}>{item.sub}</Text>
              </View>
              <Switch
                value={Boolean(prefs[item.key])}
                onValueChange={() => handleTogglePref(item.key)}
                trackColor={{ false: ZuvoTheme.surfaceElevated, true: ZuvoTheme.primary }}
                thumbColor={prefs[item.key] ? ZuvoTheme.primaryForeground : ZuvoTheme.secondary}
              />
            </View>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Blocked & Muted Accounts</Text>
        <View style={styles.card}>
          {loadingSafety ? (
            <ActivityIndicator color={ZuvoTheme.primary} />
          ) : blockedList.length === 0 ? (
            <Text style={styles.rowSub}>No blocked or muted accounts.</Text>
          ) : (
            blockedList.map((entry) => {
              const targetId = String(entry.following);
              const targetUser = entry.user;
              const isBlocked = entry.status === 'blocked';
              return (
                <View key={entry._id || targetId} style={styles.safetyRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{targetUser?.name || targetUser?.username || targetId}</Text>
                    <Text style={styles.rowSub}>
                      {targetUser?.username ? `@${targetUser.username} · ` : ''}
                      {isBlocked ? 'Blocked' : 'Muted'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {entry.muted && (
                      <TouchableOpacity style={styles.smallBtn} onPress={() => handleUnmute(targetId)}>
                        <Text style={styles.smallBtnText}>Unmute</Text>
                      </TouchableOpacity>
                    )}
                    {isBlocked && (
                      <TouchableOpacity style={styles.smallBtn} onPress={() => handleUnblock(targetId)}>
                        <Text style={[styles.smallBtnText, { color: ZuvoTheme.danger }]}>Unblock</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })
          )}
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
  container: { flex: 1, backgroundColor: ZuvoTheme.background },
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
  bannerBox: {
    height: 96,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
  },
  bannerPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 4 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    overflow: 'hidden',
    backgroundColor: ZuvoTheme.surfaceElevated,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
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
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  rowTitle: { color: ZuvoTheme.primary, fontSize: 15, fontWeight: '600' },
  rowSub: { color: ZuvoTheme.secondary, fontSize: 13, marginTop: 2 },
  safetyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderColor: ZuvoTheme.border },
  smallBtn: { backgroundColor: ZuvoTheme.surfaceSubtle, borderWidth: 1, borderColor: ZuvoTheme.borderStrong, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  smallBtnText: { color: ZuvoTheme.primary, fontSize: 12, fontWeight: '600' },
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
