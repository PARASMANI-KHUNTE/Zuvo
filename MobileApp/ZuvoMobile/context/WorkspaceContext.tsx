import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../utils/api';
import { useAuth } from './AuthContext';
import {
  BUILTIN_PRESETS,
  DEFAULT_WORKSPACE_CONFIG,
  HomeWidgetsConfig,
  MODULE_MANIFEST,
  ModuleId,
  normalizeWorkspaceConfig,
  WorkspaceConfig,
  WorkspaceModuleMeta,
  WorkspacePreset,
} from '@/constants/workspace';

const STORAGE_KEY = 'zuvo_mobile_workspace_v1';

interface WorkspaceContextType {
  config: WorkspaceConfig;
  savedPresets: WorkspacePreset[];
  manifest: WorkspaceModuleMeta[];
  builtinPresets: WorkspacePreset[];
  saving: boolean;
  isModuleEnabled: (moduleId: ModuleId) => boolean;
  updateWorkspace: (patch: Partial<WorkspaceConfig>) => Promise<void>;
  applyPreset: (presetId: string) => Promise<void>;
  toggleModule: (moduleId: ModuleId) => Promise<void>;
  toggleWidget: (widgetKey: keyof HomeWidgetsConfig) => Promise<void>;
  saveCustomPreset: (input: {
    name: string;
    description?: string;
    icon?: string;
    enabledModules?: ModuleId[];
    pinnedNav?: string[];
    homeWidgets?: HomeWidgetsConfig;
  }) => Promise<WorkspacePreset | null>;
  renamePreset: (
    presetId: string,
    patch: { name?: string; description?: string; enabledModules?: ModuleId[]; pinnedNav?: string[]; homeWidgets?: HomeWidgetsConfig }
  ) => Promise<void>;
  deletePreset: (presetId: string) => Promise<void>;
  refreshWorkspace: () => Promise<void>;
}

const builtinList = Object.values(BUILTIN_PRESETS);

const WorkspaceContext = createContext<WorkspaceContextType>({
  config: DEFAULT_WORKSPACE_CONFIG,
  savedPresets: [],
  manifest: MODULE_MANIFEST,
  builtinPresets: builtinList,
  saving: false,
  isModuleEnabled: (id) => DEFAULT_WORKSPACE_CONFIG.enabledModules.includes(id),
  updateWorkspace: async () => {},
  applyPreset: async () => {},
  toggleModule: async () => {},
  toggleWidget: async () => {},
  saveCustomPreset: async () => null,
  renamePreset: async () => {},
  deletePreset: async () => {},
  refreshWorkspace: async () => {},
});

export const useWorkspace = () => useContext(WorkspaceContext);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user, accessToken } = useAuth();
  const [config, setConfig] = useState<WorkspaceConfig>(() => normalizeWorkspaceConfig(DEFAULT_WORKSPACE_CONFIG));
  const [savedPresets, setSavedPresets] = useState<WorkspacePreset[]>([]);
  const [manifest, setManifest] = useState<WorkspaceModuleMeta[]>(MODULE_MANIFEST);
  const [builtinPresets, setBuiltinPresets] = useState<WorkspacePreset[]>(builtinList);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw);
        setConfig(normalizeWorkspaceConfig(parsed?.config || parsed));
        if (Array.isArray(parsed?.savedPresets)) {
          setSavedPresets(parsed.savedPresets);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const persistLocal = useCallback((nextCfg: WorkspaceConfig, nextSaved: WorkspacePreset[]) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ config: nextCfg, savedPresets: nextSaved })).catch(() => {});
  }, []);

  useEffect(() => {
    if (user?.workspaceConfig) {
      const nextCfg = normalizeWorkspaceConfig(user.workspaceConfig as Partial<WorkspaceConfig>);
      const nextSaved = Array.isArray(user.savedPresets) ? user.savedPresets : savedPresets;
      setConfig(nextCfg);
      if (Array.isArray(user.savedPresets)) {
        setSavedPresets(user.savedPresets);
      }
      persistLocal(nextCfg, nextSaved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.workspaceConfig, user?.savedPresets]);

  const applyServerPayload = useCallback(
    (data: any) => {
      if (!data) return;
      const nextCfg = data.workspaceConfig ? normalizeWorkspaceConfig(data.workspaceConfig) : config;
      const nextSaved: WorkspacePreset[] = Array.isArray(data.savedPresets) ? data.savedPresets : savedPresets;
      setConfig(nextCfg);
      setSavedPresets(nextSaved);
      if (Array.isArray(data.manifest) && data.manifest.length > 0) {
        setManifest(data.manifest);
      }
      if (data.builtinPresets && typeof data.builtinPresets === 'object') {
        setBuiltinPresets(Object.values(data.builtinPresets));
      }
      persistLocal(nextCfg, nextSaved);
    },
    [config, savedPresets, persistLocal]
  );

  const refreshWorkspace = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await api.get('/api/v1/auth/workspace');
      if (res.data?.success) {
        applyServerPayload(res.data.data);
      }
    } catch {
      // keep cached state
    }
  }, [accessToken, applyServerPayload]);

  useEffect(() => {
    if (accessToken) {
      refreshWorkspace();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  const updateWorkspace = useCallback(
    async (patch: Partial<WorkspaceConfig>) => {
      const optimistic = normalizeWorkspaceConfig({
        ...config,
        ...patch,
        homeWidgets: {
          ...config.homeWidgets,
          ...(patch.homeWidgets || {}),
        },
      });
      setConfig(optimistic);
      persistLocal(optimistic, savedPresets);

      if (!accessToken) return;
      setSaving(true);
      try {
        const res = await api.put('/api/v1/auth/workspace', patch);
        if (res.data?.success && res.data?.data) {
          applyServerPayload(res.data.data);
        }
      } finally {
        setSaving(false);
      }
    },
    [config, savedPresets, accessToken, persistLocal, applyServerPayload]
  );

  const applyPreset = useCallback(
    async (presetId: string) => {
      const builtin = builtinPresets.find((p) => p.id === presetId) || BUILTIN_PRESETS[presetId];
      if (builtin) {
        await updateWorkspace({
          activePresetId: builtin.id,
          enabledModules: [...builtin.enabledModules],
          pinnedNav: [...builtin.pinnedNav],
          homeWidgets: { ...builtin.homeWidgets },
        });
        return;
      }
      const custom = savedPresets.find((p) => (p.presetId || p.id) === presetId);
      if (custom) {
        await updateWorkspace({
          activePresetId: custom.presetId || custom.id,
          enabledModules: [...custom.enabledModules],
          pinnedNav: [...(custom.pinnedNav || [])],
          homeWidgets: { ...(custom.homeWidgets || {}) },
        });
      }
    },
    [builtinPresets, savedPresets, updateWorkspace]
  );

  const toggleModule = useCallback(
    async (moduleId: ModuleId) => {
      const exists = config.enabledModules.includes(moduleId);
      if (exists && config.enabledModules.length <= 1) {
        throw new Error('Keep at least one module active in your workspace.');
      }
      const nextModules = exists
        ? config.enabledModules.filter((m) => m !== moduleId)
        : [...config.enabledModules, moduleId];
      const nextPinned = exists ? config.pinnedNav.filter((m) => m !== moduleId) : config.pinnedNav;
      await updateWorkspace({
        activePresetId: 'custom',
        enabledModules: nextModules,
        pinnedNav: nextPinned,
      });
    },
    [config, updateWorkspace]
  );

  const toggleWidget = useCallback(
    async (widgetKey: keyof HomeWidgetsConfig) => {
      const currentVal = Boolean(config.homeWidgets?.[widgetKey]);
      await updateWorkspace({
        activePresetId: 'custom',
        homeWidgets: {
          ...config.homeWidgets,
          [widgetKey]: !currentVal,
        },
      });
    },
    [config, updateWorkspace]
  );

  const saveCustomPreset = useCallback(
    async (input: {
      name: string;
      description?: string;
      icon?: string;
      enabledModules?: ModuleId[];
      pinnedNav?: string[];
      homeWidgets?: HomeWidgetsConfig;
    }): Promise<WorkspacePreset | null> => {
      if (!accessToken) return null;
      setSaving(true);
      try {
        const res = await api.post('/api/v1/auth/presets', {
          name: input.name,
          description: input.description || '',
          icon: input.icon || 'bookmark',
          enabledModules: input.enabledModules || config.enabledModules,
          pinnedNav: input.pinnedNav || config.pinnedNav,
          homeWidgets: input.homeWidgets || config.homeWidgets,
        });
        if (res.data?.success && res.data?.data) {
          applyServerPayload(res.data.data);
          return res.data.data.preset || null;
        }
        return null;
      } finally {
        setSaving(false);
      }
    },
    [accessToken, config, applyServerPayload]
  );

  const renamePreset = useCallback(
    async (
      presetId: string,
      patch: { name?: string; description?: string; enabledModules?: ModuleId[]; pinnedNav?: string[]; homeWidgets?: HomeWidgetsConfig }
    ) => {
      if (!accessToken) return;
      setSaving(true);
      try {
        const res = await api.put(`/api/v1/auth/presets/${encodeURIComponent(presetId)}`, patch);
        if (res.data?.success && res.data?.data) {
          applyServerPayload(res.data.data);
        }
      } finally {
        setSaving(false);
      }
    },
    [accessToken, applyServerPayload]
  );

  const deletePreset = useCallback(
    async (presetId: string) => {
      if (!accessToken) return;
      setSaving(true);
      try {
        const res = await api.delete(`/api/v1/auth/presets/${encodeURIComponent(presetId)}`);
        if (res.data?.success && res.data?.data) {
          applyServerPayload(res.data.data);
        }
      } finally {
        setSaving(false);
      }
    },
    [accessToken, applyServerPayload]
  );

  const isModuleEnabled = useCallback(
    (moduleId: ModuleId) => config.enabledModules.includes(moduleId),
    [config.enabledModules]
  );

  const value = useMemo<WorkspaceContextType>(
    () => ({
      config,
      savedPresets,
      manifest,
      builtinPresets,
      saving,
      isModuleEnabled,
      updateWorkspace,
      applyPreset,
      toggleModule,
      toggleWidget,
      saveCustomPreset,
      renamePreset,
      deletePreset,
      refreshWorkspace,
    }),
    [
      config,
      savedPresets,
      manifest,
      builtinPresets,
      saving,
      isModuleEnabled,
      updateWorkspace,
      applyPreset,
      toggleModule,
      toggleWidget,
      saveCustomPreset,
      renamePreset,
      deletePreset,
      refreshWorkspace,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
