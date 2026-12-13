"use client";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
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
} from "@/lib/workspace";

const STORAGE_KEY = "zuvo_workspace_v1";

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
    renamePreset: (presetId: string, patch: { name?: string; description?: string; enabledModules?: ModuleId[]; pinnedNav?: string[]; homeWidgets?: HomeWidgetsConfig }) => Promise<void>;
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

function persistLocal(config: WorkspaceConfig, savedPresets: WorkspacePreset[]) {
    if (typeof window === "undefined") return;
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ config, savedPresets }));
    } catch {
        // ignore storage limits
    }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
    const { user, isAuthenticated, setUser } = useAuth();
    const [config, setConfig] = useState<WorkspaceConfig>(() => {
        if (typeof window !== "undefined") {
            try {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    return normalizeWorkspaceConfig(parsed?.config || parsed);
                }
            } catch {
                // ignore malformed storage
            }
        }
        return normalizeWorkspaceConfig(DEFAULT_WORKSPACE_CONFIG);
    });
    const [savedPresets, setSavedPresets] = useState<WorkspacePreset[]>(() => {
        if (typeof window !== "undefined") {
            try {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed?.savedPresets)) return parsed.savedPresets;
                }
            } catch {
                // ignore
            }
        }
        return [];
    });
    const [manifest, setManifest] = useState<WorkspaceModuleMeta[]>(MODULE_MANIFEST);
    const [builtinPresets, setBuiltinPresets] = useState<WorkspacePreset[]>(builtinList);
    const [saving, setSaving] = useState(false);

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
            const nextCfg = data.workspaceConfig
                ? normalizeWorkspaceConfig(data.workspaceConfig)
                : config;
            const nextSaved: WorkspacePreset[] = Array.isArray(data.savedPresets)
                ? data.savedPresets
                : savedPresets;
            setConfig(nextCfg);
            setSavedPresets(nextSaved);
            if (Array.isArray(data.manifest) && data.manifest.length > 0) {
                setManifest(data.manifest);
            }
            if (data.builtinPresets && typeof data.builtinPresets === "object") {
                setBuiltinPresets(Object.values(data.builtinPresets));
            }
            persistLocal(nextCfg, nextSaved);
            if (user) {
                setUser({
                    ...user,
                    workspaceConfig: nextCfg as unknown as typeof user.workspaceConfig,
                    savedPresets: nextSaved,
                });
            }
        },
        [config, savedPresets, user, setUser]
    );

    const refreshWorkspace = useCallback(async () => {
        if (!isAuthenticated) return;
        try {
            const res = await apiClient.get("/auth/workspace");
            if (res.data?.success) {
                applyServerPayload(res.data.data);
            }
        } catch {
            // rely on cached workspace state
        }
    }, [isAuthenticated, applyServerPayload]);

    useEffect(() => {
        if (isAuthenticated) {
            refreshWorkspace();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isAuthenticated]);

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

            if (!isAuthenticated) return;
            setSaving(true);
            try {
                const res = await apiClient.put("/auth/workspace", patch);
                if (res.data?.success && res.data?.data) {
                    applyServerPayload(res.data.data);
                }
            } finally {
                setSaving(false);
            }
        },
        [config, savedPresets, isAuthenticated, applyServerPayload]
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
                throw new Error("Keep at least one module active in your workspace.");
            }
            const nextModules = exists
                ? config.enabledModules.filter((m) => m !== moduleId)
                : [...config.enabledModules, moduleId];
            const nextPinned = exists
                ? config.pinnedNav.filter((m) => m !== moduleId)
                : config.pinnedNav;
            await updateWorkspace({
                activePresetId: "custom",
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
                activePresetId: "custom",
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
            if (!isAuthenticated) return null;
            setSaving(true);
            try {
                const res = await apiClient.post("/auth/presets", {
                    name: input.name,
                    description: input.description || "",
                    icon: input.icon || "bookmark",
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
        [isAuthenticated, config, applyServerPayload]
    );

    const renamePreset = useCallback(
        async (
            presetId: string,
            patch: {
                name?: string;
                description?: string;
                enabledModules?: ModuleId[];
                pinnedNav?: string[];
                homeWidgets?: HomeWidgetsConfig;
            }
        ) => {
            if (!isAuthenticated) return;
            setSaving(true);
            try {
                const res = await apiClient.put(`/auth/presets/${encodeURIComponent(presetId)}`, patch);
                if (res.data?.success && res.data?.data) {
                    applyServerPayload(res.data.data);
                }
            } finally {
                setSaving(false);
            }
        },
        [isAuthenticated, applyServerPayload]
    );

    const deletePreset = useCallback(
        async (presetId: string) => {
            if (!isAuthenticated) return;
            setSaving(true);
            try {
                const res = await apiClient.delete(`/auth/presets/${encodeURIComponent(presetId)}`);
                if (res.data?.success && res.data?.data) {
                    applyServerPayload(res.data.data);
                }
            } finally {
                setSaving(false);
            }
        },
        [isAuthenticated, applyServerPayload]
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
