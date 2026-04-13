import React, { useRef, useState, useCallback } from 'react';
import {
    View, Text, TouchableOpacity, StyleSheet,
    Dimensions, Alert, Platform,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
    Camera,
    useCameraDevice,
    useCameraPermission,
} from 'react-native-vision-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../navigation/types';
import { Colors } from '../constants/colors';
import { formatDuration } from '../utils/formatters';

const { height } = Dimensions.get('window');
type Nav = NativeStackNavigationProp<RootStackParamList, 'Camera'>;

export default function CameraScreen() {
    const nav = useNavigation<Nav>();
    const insets = useSafeAreaInsets();
    const { hasPermission } = useCameraPermission();
    const device = useCameraDevice('back');
    const camera = useRef<Camera>(null);

    const [isRecording, setIsRecording] = useState(false);
    const [duration, setDuration] = useState(0);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const startRecording = useCallback(async () => {
        if (!camera.current) return;
        setIsRecording(true);
        setDuration(0);
        timerRef.current = setInterval(() => setDuration(d => d + 1), 1000);

        camera.current.startRecording({
            onRecordingFinished: video => {
                if (timerRef.current) clearInterval(timerRef.current);
                setIsRecording(false);
                nav.navigate('Processing', {
                    videoUri: `file://${video.path}`,
                    videoName: `scan_${Date.now()}.mp4`,
                });
            },
            onRecordingError: err => {
                if (timerRef.current) clearInterval(timerRef.current);
                setIsRecording(false);
                Alert.alert('Recording Error', err.message);
            },
        });
    }, [nav]);

    const stopRecording = useCallback(async () => {
        if (!camera.current) return;
        await camera.current.stopRecording();
    }, []);

    if (!hasPermission || !device) {
        return (
            <View style={styles.fallback}>
                <Text style={styles.fallbackText}>
                    {!hasPermission ? 'Camera permission not granted.' : 'No camera found.'}
                </Text>
                <TouchableOpacity style={styles.backBtn} onPress={() => nav.goBack()}>
                    <Text style={styles.backBtnText}>← Go Back</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <Camera
                ref={camera}
                style={StyleSheet.absoluteFill}
                device={device}
                isActive={true}
                video={true}
                audio={false}
            />

            {/* Document frame guide */}
            <View style={styles.guide}>
                {/* 4 corners */}
                <View style={[styles.corner, { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3 }]} />
                <View style={[styles.corner, { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3 }]} />
                <View style={[styles.corner, { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3 }]} />
                <View style={[styles.corner, { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3 }]} />
                <Text style={styles.guideText}>Frame the document within the guides</Text>
            </View>

            {/* Top bar */}
            <View style={[styles.topBar, { top: insets.top + 12 }]}>
                <TouchableOpacity style={styles.iconBtn} onPress={() => nav.goBack()}>
                    <Text style={styles.iconBtnText}>✕</Text>
                </TouchableOpacity>

                {isRecording && (
                    <View style={styles.timer}>
                        <View style={styles.timerDot} />
                        <Text style={styles.timerText}>{formatDuration(duration)}</Text>
                    </View>
                )}

                <View style={{ width: 44 }} />
            </View>

            {/* Tip */}
            {!isRecording && (
                <View style={[styles.tip, { bottom: insets.bottom + 140 }]}>
                    <Text style={styles.tipText}>Move slowly · Keep document flat · Even lighting</Text>
                </View>
            )}

            {/* Record button */}
            <View style={[styles.bottomBar, { bottom: insets.bottom + 40 }]}>
                <TouchableOpacity
                    style={[styles.recordBtn, isRecording && styles.recordBtnActive]}
                    onPress={isRecording ? stopRecording : startRecording}
                    activeOpacity={0.85}
                >
                    {isRecording
                        ? <View style={styles.stopSquare} />
                        : <View style={styles.recordCircle} />}
                </TouchableOpacity>
                <Text style={styles.recordLabel}>{isRecording ? 'Tap to stop' : 'Tap to record'}</Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#000' },
    fallback: { flex: 1, backgroundColor: Colors.background, justifyContent: 'center', alignItems: 'center', gap: 20 },
    fallbackText: { color: Colors.white, fontSize: 16, textAlign: 'center', paddingHorizontal: 32 },
    backBtn: { paddingHorizontal: 24, paddingVertical: 12, borderWidth: 1, borderColor: Colors.border, borderRadius: 10 },
    backBtnText: { color: Colors.white },
    guide: {
        position: 'absolute', top: height * 0.18, left: 28, right: 28, height: height * 0.54,
        justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 10,
    },
    corner: { position: 'absolute', width: 28, height: 28, borderColor: Colors.accent, borderRadius: 2 },
    guideText: { color: '#ffffff80', fontSize: 12 },
    topBar: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#00000060', justifyContent: 'center', alignItems: 'center' },
    iconBtnText: { color: Colors.white, fontSize: 18 },
    timer: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: '#00000080', borderRadius: 20 },
    timerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.danger },
    timerText: { color: Colors.white, fontSize: 15, fontWeight: '700' },
    tip: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
    tipText: { color: '#ffffffcc', fontSize: 12, backgroundColor: '#00000060', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20 },
    bottomBar: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 10 },
    recordBtn: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: '#ffffff80', justifyContent: 'center', alignItems: 'center', backgroundColor: '#00000040' },
    recordBtnActive: { borderColor: Colors.danger },
    recordCircle: { width: 52, height: 52, borderRadius: 26, backgroundColor: Colors.danger },
    stopSquare: { width: 26, height: 26, borderRadius: 6, backgroundColor: Colors.danger },
    recordLabel: { color: '#ffffff80', fontSize: 13 },
});