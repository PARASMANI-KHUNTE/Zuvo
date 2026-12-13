const { describe, it } = require("node:test");
const assert = require("node:assert");

const workspaceManifest = require("../shared/domain/workspaceManifest");
const { createWorkspaceHandlers } = require("../services/auth/src/controllers/workspace");
const {
    workspaceUpdateSchema,
    createPresetSchema,
    updatePresetSchema,
    themeUpdateSchema
} = require("../services/auth/src/validations/auth");

function callHandler(handler, req) {
    return new Promise((resolve, reject) => {
        const res = {
            statusCode: 200,
            body: null,
            status(code) {
                this.statusCode = code;
                return this;
            },
            json(payload) {
                this.body = payload;
                resolve(this);
                return this;
            }
        };
        try {
            handler(req, res, (err) => {
                if (err) reject(err);
                else resolve(res);
            });
        } catch (err) {
            reject(err);
        }
    });
}

function createFakeRedis() {
    const store = new Map();
    return {
        isOpen: true,
        store,
        deletedKeys: [],
        async get(key) {
            return store.has(key) ? store.get(key) : null;
        },
        async set(key, value) {
            store.set(key, value);
        },
        async del(key) {
            this.deletedKeys.push(key);
            store.delete(key);
        }
    };
}

function createInMemoryUser(initial = {}) {
    const doc = {
        _id: initial._id || "507f1f77bcf86cd799439011",
        workspaceConfig: initial.workspaceConfig || { ...workspaceManifest.DEFAULT_WORKSPACE_CONFIG },
        savedPresets: initial.savedPresets ? [...initial.savedPresets] : [],
        uiPreferences: initial.uiPreferences || { theme: { ...workspaceManifest.DEFAULT_APP_THEME } },
        saveCount: 0,
        async save() {
            this.saveCount += 1;
            return this;
        }
    };

    const Model = {
        findById(id) {
            const matches = String(id) === String(doc._id);
            const result = matches ? doc : null;
            return {
                select() {
                    return {
                        lean: async () => result
                    };
                },
                then(resolve, reject) {
                    return Promise.resolve(result).then(resolve, reject);
                }
            };
        }
    };

    return { doc, Model };
}

describe("Issue #129: Workspace Manifest, Presets & Theme Engine Backend", () => {
    it("exports canonical modules, 8 builtin presets, and 7 app themes", () => {
        assert.strictEqual(workspaceManifest.MODULE_IDS.length, 15);
        assert.strictEqual(workspaceManifest.MODULE_MANIFEST.length, 15);
        assert.strictEqual(Object.keys(workspaceManifest.BUILTIN_PRESETS).length, 8);
        assert.strictEqual(Object.keys(workspaceManifest.APP_THEME_PRESETS).length, 7);

        for (const preset of Object.values(workspaceManifest.BUILTIN_PRESETS)) {
            assert.ok(preset.enabledModules.length > 0, `Preset ${preset.id} has modules`);
            for (const pin of preset.pinnedNav) {
                assert.ok(preset.enabledModules.includes(pin), `Pinned tab ${pin} must be enabled in ${preset.id}`);
            }
        }
    });

    it("computes WCAG readable contrast foreground and normalizes invalid theme/workspace values", () => {
        assert.strictEqual(workspaceManifest.computeContrastForeground("#FFFFFF"), "#09090B");
        assert.strictEqual(workspaceManifest.computeContrastForeground("#09090B"), "#FFFFFF");
        assert.strictEqual(workspaceManifest.computeContrastForeground("#10B981"), "#09090B");
        assert.strictEqual(workspaceManifest.computeContrastForeground("#1D4ED8"), "#FFFFFF");

        const ws = workspaceManifest.normalizeWorkspaceConfig({
            enabledModules: ["feed", "not_real", "chat", "chat"],
            pinnedNav: ["marketplace", "chat", "feed", "explore", "shorts", "stories", "live"],
            onboardingCompletedModules: true
        });
        assert.deepStrictEqual(ws.enabledModules, ["feed", "chat"]);
        assert.deepStrictEqual(ws.pinnedNav, ["chat", "feed"]);
        assert.strictEqual(ws.onboardingCompletedModules, true);

        const theme = workspaceManifest.normalizeThemeConfig({
            presetId: "unknown_theme",
            accentHex: "invalid-hex",
            density: "compact"
        });
        assert.strictEqual(theme.presetId, "noir");
        assert.strictEqual(theme.accentHex, null);
        assert.strictEqual(theme.density, "compact");
        assert.strictEqual(theme.contrastForeground, "#09090B");
    });

    it("validates workspace, preset, and theme Joi payloads strictly", () => {
        const badMod = workspaceUpdateSchema.validate({ enabledModules: ["non_existent_module"] });
        assert.ok(badMod.error, "Unknown module must fail Joi validation");

        const tooManyPins = createPresetSchema.validate({
            name: "Busy Mode",
            enabledModules: ["feed", "explore", "stories", "shorts", "chat", "marketplace"],
            pinnedNav: ["feed", "explore", "stories", "shorts", "chat", "marketplace"]
        });
        assert.ok(tooManyPins.error, "More than 5 pinnedNav entries must fail validation");

        const badHex = themeUpdateSchema.validate({ accentHex: "red" });
        assert.ok(badHex.error, "Non-hex accent must fail validation");

        const validPreset = updatePresetSchema.validate({ name: "Renamed Focus", linkedThemePresetId: "oled" });
        assert.strictEqual(validPreset.error, undefined);
    });

    it("reads through and invalidates Redis workspace cache across getWorkspace and updateWorkspace", async () => {
        const { doc, Model } = createInMemoryUser();
        const redis = createFakeRedis();
        const handlers = createWorkspaceHandlers({ UserModel: Model, redis });

        // First read populates cache
        const res1 = await callHandler(handlers.getWorkspace, { user: { id: doc._id } });
        assert.strictEqual(res1.statusCode, 200);
        assert.strictEqual(res1.body.data.workspaceConfig.activePresetId, "standard");
        assert.ok(redis.store.has(`user:workspace:${doc._id}`));

        // Apply 'minimal' preset invalidates cache and updates linked theme + modules
        const res2 = await callHandler(handlers.updateWorkspace, {
            user: { id: doc._id },
            body: { presetId: "minimal", onboardingCompletedModules: true }
        });
        assert.strictEqual(res2.statusCode, 200);
        assert.strictEqual(res2.body.data.workspaceConfig.activePresetId, "minimal");
        assert.deepStrictEqual(res2.body.data.workspaceConfig.enabledModules, ["feed", "stories", "chat"]);
        assert.strictEqual(res2.body.data.workspaceConfig.onboardingCompletedModules, true);
        assert.ok(redis.deletedKeys.includes(`user:workspace:${doc._id}`));
    });

    it("enforces preset CRUD rules (duplicate name 409, max limit 400, delete clears activePresetId)", async () => {
        const { doc, Model } = createInMemoryUser();
        const redis = createFakeRedis();
        const handlers = createWorkspaceHandlers({ UserModel: Model, redis });

        // Create custom preset and apply immediately
        const createRes = await callHandler(handlers.createPreset, {
            user: { id: doc._id },
            body: {
                name: "Work Focus",
                enabledModules: ["feed", "chat", "jobs"],
                pinnedNav: ["feed", "chat", "jobs"],
                linkedThemePresetId: "daylight",
                applyImmediately: true
            }
        });
        assert.strictEqual(createRes.statusCode, 201);
        const createdId = createRes.body.data.preset.id;
        assert.strictEqual(createRes.body.data.workspaceConfig.activePresetId, createdId);

        // Duplicate name rejected (409)
        const dupRes = await callHandler(handlers.createPreset, {
            user: { id: doc._id },
            body: { name: "work focus", enabledModules: ["feed"] }
        });
        assert.strictEqual(dupRes.statusCode, 409);

        // Update preset updates active workspaceConfig automatically when active
        const updRes = await callHandler(handlers.updatePreset, {
            user: { id: doc._id },
            params: { presetId: createdId },
            body: { name: "Office Mode", enabledModules: ["feed", "chat"] }
        });
        assert.strictEqual(updRes.statusCode, 200);
        assert.deepStrictEqual(updRes.body.data.workspaceConfig.enabledModules, ["feed", "chat"]);

        // Delete active preset reverts activePresetId cleanly to "custom"
        const delRes = await callHandler(handlers.deletePreset, {
            user: { id: doc._id },
            params: { presetId: createdId }
        });
        assert.strictEqual(delRes.statusCode, 200);
        assert.strictEqual(delRes.body.data.savedPresets.length, 0);
        assert.strictEqual(delRes.body.data.workspaceConfig.activePresetId, "custom");

        // Enforce MAX_SAVED_PRESETS (10)
        doc.savedPresets = Array.from({ length: workspaceManifest.MAX_SAVED_PRESETS }, (_, i) => ({
            id: `p_${i}`,
            name: `Preset ${i}`,
            enabledModules: ["feed"]
        }));
        const capRes = await callHandler(handlers.createPreset, {
            user: { id: doc._id },
            body: { name: "Overflow", enabledModules: ["feed"] }
        });
        assert.strictEqual(capRes.statusCode, 400);
    });

    it("updates user theme preferences and computes contrast foreground cleanly", async () => {
        const { doc, Model } = createInMemoryUser();
        const redis = createFakeRedis();
        const handlers = createWorkspaceHandlers({ UserModel: Model, redis });

        const res = await callHandler(handlers.updateTheme, {
            user: { id: doc._id },
            body: {
                presetId: "emerald",
                mode: "dark",
                accentHex: "#10b981",
                density: "compact",
                radius: "pill",
                fontScale: "lg"
            }
        });
        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.body.data.presetId, "emerald");
        assert.strictEqual(res.body.data.accentHex, "#10B981");
        assert.strictEqual(res.body.data.density, "compact");
        assert.strictEqual(res.body.data.contrastForeground, "#09090B");
        assert.ok(redis.deletedKeys.includes(`user:workspace:${doc._id}`));
    });
});
