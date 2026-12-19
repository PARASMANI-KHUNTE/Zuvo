const logger = require("./logger");

/**
 * Enterprise Secret Manager
 * Provider-agnostic interface for fetching sensitive configuration.
 */
class SecretManager {
    constructor(provider = "env") {
        this.provider = provider;
        this.cache = new Map();
    }

    /**
     * Get a secret by key.
     * Supports caching to reduce external provider calls.
     */
    async getSecret(key, defaultValue = null) {
        if (this.cache.has(key)) {
            return this.cache.get(key);
        }

        let value;

        switch (this.provider) {
            case "vault": {
                const vaultAddr = (process.env.VAULT_ADDR || "").replace(/\/+$/, "");
                const vaultToken = process.env.VAULT_TOKEN || "";
                const vaultPath = (process.env.VAULT_SECRET_PATH || "v1/secret/data/zuvo").replace(/^\/+/, "");
                if (vaultAddr && vaultToken && typeof fetch === "function") {
                    try {
                        const res = await fetch(`${vaultAddr}/${vaultPath}`, {
                            headers: { "X-Vault-Token": vaultToken },
                            signal: AbortSignal.timeout(3000),
                        });
                        if (res.ok) {
                            const body = await res.json();
                            const kvData = body?.data?.data || body?.data || {};
                            if (kvData && kvData[key] !== undefined) {
                                value = kvData[key];
                                break;
                            }
                        }
                    } catch (err) {
                        logger.warn(`Vault lookup failed for ${key}, using ENV fallback: ${err.message}`);
                    }
                }
                value = process.env[key];
                break;
            }
            case "env":
            default:
                value = process.env[key];
                break;
        }

        const finalValue = value || defaultValue;

        if (finalValue) {
            this.cache.set(key, finalValue);
        }

        return finalValue;
    }

    /**
     * Flush the cache (useful for secret rotation).
     */
    flushCache() {
        this.cache.clear();
        logger.info("Secret manager cache flushed.");
    }
}

// Singleton instance
const secrets = new SecretManager(process.env.SECRET_PROVIDER || "env");

module.exports = secrets;
