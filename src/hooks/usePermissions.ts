/**
 * src/hooks/usePermissions.ts
 * ---------------------------
 * Handles runtime permission requests for:
 *   - Camera  (needed by CameraScreen)
 *   - Microphone  (needed for video recording on some devices)
 *   - Read / Write external storage  (Android < 13, gallery access)
 *   - Photo Library  (iOS, gallery access)
 *
 * Usage:
 *   const { cameraReady, galleryReady, requestCamera, requestGallery } = usePermissions();
 */

import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import {
    Camera,
    CameraPermissionStatus,
} from 'react-native-vision-camera';
import {
    check,
    request,
    PERMISSIONS,
    RESULTS,
    PermissionStatus,
    openSettings,
} from 'react-native-permissions';

// ─── Types ────────────────────────────────────────────────────────────────────

export type PermState = 'unknown' | 'granted' | 'denied' | 'blocked';

export interface UsePermissionsReturn {
    /** Camera + microphone both granted → safe to open CameraScreen */
    cameraReady: boolean;
    /** Gallery / photo-library permission granted → safe to use image picker */
    galleryReady: boolean;

    cameraStatus: PermState;
    micStatus: PermState;
    galleryStatus: PermState;

    /** Ask for camera + microphone. Resolves to true if both granted. */
    requestCamera: () => Promise<boolean>;
    /** Ask for gallery / photo library. Resolves to true if granted. */
    requestGallery: () => Promise<boolean>;
    /** Re-check current statuses without prompting. */
    recheck: () => Promise<void>;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toPermState(status: PermissionStatus | CameraPermissionStatus): PermState {
    switch (status) {
        case RESULTS.GRANTED:
        case 'granted':
            return 'granted';
        case RESULTS.DENIED:
        case 'not-determined':
            return 'denied';
        case RESULTS.BLOCKED:
        case 'denied': // vision-camera uses 'denied' for permanently denied
            return 'blocked';
        default:
            return 'unknown';
    }
}

function showBlockedAlert(permissionName: string) {
    Alert.alert(
        `${permissionName} permission required`,
        `Please enable it in Settings to continue.`,
        [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Open Settings',
                onPress: () => {
                    if (Platform.OS === 'ios') {
                        Linking.openURL('app-settings:');
                    } else {
                        openSettings().catch(() => Linking.openSettings());
                    }
                },
            },
        ],
    );
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function usePermissions(): UsePermissionsReturn {
    const [cameraStatus, setCameraStatus] = useState<PermState>('unknown');
    const [micStatus, setMicStatus] = useState<PermState>('unknown');
    const [galleryStatus, setGalleryStatus] = useState<PermState>('unknown');

    // ── Check current statuses (no prompt) ──────────────────────────────────────
    const recheck = useCallback(async () => {
        // Camera — via react-native-vision-camera
        const camPerm = await Camera.getCameraPermissionStatus();
        setCameraStatus(toPermState(camPerm));

        const micPerm = await Camera.getMicrophonePermissionStatus();
        setMicStatus(toPermState(micPerm));

        // Gallery
        if (Platform.OS === 'ios') {
            const res = await check(PERMISSIONS.IOS.PHOTO_LIBRARY);
            setGalleryStatus(toPermState(res));
        } else {
            // Android 13+ uses READ_MEDIA_VIDEO; older uses READ_EXTERNAL_STORAGE
            const perm =
                parseInt(Platform.Version as string, 10) >= 33
                    ? PERMISSIONS.ANDROID.READ_MEDIA_VIDEO
                    : PERMISSIONS.ANDROID.READ_EXTERNAL_STORAGE;
            const res = await check(perm);
            setGalleryStatus(toPermState(res));
        }
    }, []);

    // Check on mount
    useEffect(() => {
        recheck();
    }, [recheck]);

    // ── Request camera + mic ─────────────────────────────────────────────────────
    const requestCamera = useCallback(async (): Promise<boolean> => {
        // Camera
        let camResult = await Camera.getCameraPermissionStatus();
        if (camResult !== 'granted') {
            camResult = await Camera.requestCameraPermission();
        }
        const camState = toPermState(camResult);
        setCameraStatus(camState);

        if (camState === 'blocked') {
            showBlockedAlert('Camera');
            return false;
        }

        // Microphone
        let micResult = await Camera.getMicrophonePermissionStatus();
        if (micResult !== 'granted') {
            micResult = await Camera.requestMicrophonePermission();
        }
        const micState = toPermState(micResult);
        setMicStatus(micState);

        if (micState === 'blocked') {
            showBlockedAlert('Microphone');
            return false;
        }

        return camState === 'granted' && micState === 'granted';
    }, []);

    // ── Request gallery ──────────────────────────────────────────────────────────
    const requestGallery = useCallback(async (): Promise<boolean> => {
        let perm: PermissionStatus;

        if (Platform.OS === 'ios') {
            perm = await request(PERMISSIONS.IOS.PHOTO_LIBRARY);
        } else {
            const androidPerm =
                parseInt(Platform.Version as string, 10) >= 33
                    ? PERMISSIONS.ANDROID.READ_MEDIA_VIDEO
                    : PERMISSIONS.ANDROID.READ_EXTERNAL_STORAGE;
            perm = await request(androidPerm);
        }

        const state = toPermState(perm);
        setGalleryStatus(state);

        if (state === 'blocked') {
            showBlockedAlert('Photo Library');
            return false;
        }

        return state === 'granted';
    }, []);

    const cameraReady = cameraStatus === 'granted' && micStatus === 'granted';
    const galleryReady = galleryStatus === 'granted';

    return {
        cameraReady,
        galleryReady,
        cameraStatus,
        micStatus,
        galleryStatus,
        requestCamera,
        requestGallery,
        recheck,
    };
}