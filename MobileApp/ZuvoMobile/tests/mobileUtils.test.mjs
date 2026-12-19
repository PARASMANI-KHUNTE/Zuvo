import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.join(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(mobileRoot, relPath), 'utf8');
}

describe('Mobile critical fixes & security regression tests (#176)', () => {
  it('Explore quick-like sends explicit like/unlike action', () => {
    const src = read('app/(tabs)/search.tsx');
    assert.match(src, /action:\s*nextLiked\s*\?\s*'like'\s*:\s*'unlike'/);
  });

  it('Edit post requires title only for articles', () => {
    const src = read('app/post/edit/[id].tsx');
    assert.match(src, /postType === 'article' && !title\.trim\(\)/);
  });

  it('OAuth login/register forward refreshToken and AuthContext clears org/workspace/theme caches on logout', () => {
    assert.match(read('app/auth/login.tsx'), /queryParams\.refreshToken/);
    assert.match(read('app/auth/register.tsx'), /queryParams\.refreshToken/);
    const authCtx = read('context/AuthContext.tsx');
    assert.match(authCtx, /setActiveOrgContext\(null,\s*null\)/);
    assert.match(authCtx, /zuvo_mobile_workspace_v1/);
    assert.match(authCtx, /zuvo_mobile_app_theme/);
  });

  it('Reset password enforces password complexity matching backend Joi rule', () => {
    const src = read('app/auth/reset-password.tsx');
    assert.match(src, /\(\?=.*\[a-z\]\)\(\?=.*\[A-Z\]\)\(\?=.*\\d\)/);
  });

  it('Admin feed config preserves explicit 0 weight', () => {
    const src = read('app/admin.tsx');
    assert.match(src, /Number\.isFinite\(n\) && n >= 0/);
  });

  it('Messages merges incoming offer updates and avoids fake offer success toasts', () => {
    const src = read('app/messages.tsx');
    assert.match(src, /updated\[existingIdx\] = \{ \.\.\.updated\[existingIdx\], \.\.\.incoming \}/);
    assert.doesNotMatch(src, /marketplace\/offers\/\$\{item\._id\}.*\.catch\(\(\) => null\)/);
  });

  it('Live stream & Spaces avoid fake success alerts, listen for live events, and do not re-join on promote', () => {
    const live = read('app/live/[id].tsx');
    assert.match(live, /stream:viewers/);
    assert.match(live, /stream:ended/);
    assert.doesNotMatch(live, /cohost\/request'\)\.catch\(\(\) => null\)/);

    const space = read('app/space/[id].tsx');
    assert.match(space, /nextSpeakerIds/);
    assert.doesNotMatch(space, /speakers\/\$\{targetUserId\}.*\.catch\(\(\) => null\)/);
  });

  it('Org context passes slug/role/logo, SocketContext guards stale connect_error, and ToastContext clears timer', () => {
    assert.match(read('app/org/[slug].tsx'), /slug:\s*org\.slug,\s*role:\s*org\.viewerRole,\s*logo:\s*org\.logo/);
    assert.match(read('context/SocketContext.tsx'), /if \(version !== connectionVersion\.current\) return;/);
    assert.match(read('context/ToastContext.tsx'), /clearTimeout\(timerRef\.current\)/);
  });

  it('External URLs in Markdown and Profile check safe URL schemes before Linking.openURL', () => {
    assert.match(read('components/markdown.tsx'), /https\?:|mailto:/);
    assert.match(read('app/profile/[username].tsx'), /https\?:/);
  });

  it('Marketplace omits hardcoded Bengaluru coords and Settings uses dynamic theme (#193)', () => {
    const marketplace = read('app/marketplace.tsx');
    assert.doesNotMatch(marketplace, /77\.6245/);
    assert.doesNotMatch(marketplace, /12\.9352/);
    assert.match(marketplace, /loadError/);

    const settings = read('app/settings.tsx');
    assert.match(settings, /createStyles\(theme\)/);
    assert.doesNotMatch(settings, /ZuvoTheme\./);
  });
});
