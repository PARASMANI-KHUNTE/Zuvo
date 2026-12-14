import Constants from 'expo-constants';

export function isExpoGoRuntime(): boolean {
  return Constants.appOwnership === 'expo';
}

export function isNativeWebRtcAvailable(): boolean {
  if (isExpoGoRuntime()) return false;
  try {
    // Check if native LiveKit WebRTC globals/module are registered in custom dev client
    const globals = globalThis as Record<string, unknown>;
    return Boolean(globals.RTCPeerConnection || globals.LiveKitNativeReady);
  } catch {
    return false;
  }
}

export const DEV_BUILD_NOTICE =
  'Real-time WebRTC audio/video tracks require an Expo Development Build (eas build --profile development). Signaling, call history, and live chat work in Expo Go too.';
