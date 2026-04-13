import { Platform, PermissionsAndroid, Alert } from 'react-native';
import { Camera } from 'react-native-vision-camera';

export async function requestCameraPermission(): Promise<boolean> {
  const permission = await Camera.requestCameraPermission();
  return permission === 'granted';
}

export async function requestStoragePermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (Platform.Version >= 33) {
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO,
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }
  const result = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
    PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
  ]);
  return (
    result['android.permission.READ_EXTERNAL_STORAGE'] === 'granted' &&
    result['android.permission.WRITE_EXTERNAL_STORAGE'] === 'granted'
  );
}