import React, { useEffect, useRef, useState } from 'react';
import {
    View, Text, TouchableOpacity, StyleSheet,
    Animated, Alert, Platform, StatusBar as RNStatusBar,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { launchImageLibrary } from 'react-native-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../navigation/types';
import { Colors } from '../constants/colors';
import { ApiService } from '../services/api';
import { requestCameraPermission, requestStoragePermission } from '../utils/permissions';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Home'>;

export default function HomeScreen() {
    const nav = useNavigation<Nav>();
    const insets = useSafeAreaInsets();
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(30)).current;
    const scanAnim = useRef(new Animated.Value(0)).current;
    const [serverOk, setServerOk] = useState<boolean | null>(null);

    useEffect(() => {
        // Fade in
        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
            Animated.timing(slideAnim, { toValue: 0, duration: 700, useNativeDriver: true }),
        ]).start();

        // Scanner line loop
        Animated.loop(
            Animated.sequence([
                Animated.timing(scanAnim, { toValue: 1, duration: 2000, useNativeDriver: true }),
                Animated.timing(scanAnim, { toValue: 0, duration: 2000, useNativeDriver: true }),
            ]),
        ).start();

        // Check server
        ApiService.ping().then(setServerOk);
    }, []);

    const handleRecord = async () => {
        try {
            const ok = await requestCameraPermission();
            if (!ok) {
                Alert.alert('Permission Required', 'Camera permission is needed to record video.');
                return;
            }
            nav.navigate('Camera');
        } catch (e) {
            console.error('Record button error:', e);
            Alert.alert('Error checking camera', String(e));
        }
    };

    const handleImport = async () => {
        try {
            const ok = await requestStoragePermission();
            if (!ok) {
                Alert.alert('Permission Required', 'Storage permission is needed to import video.');
                return;
            }
            const result = await launchImageLibrary({ mediaType: 'video', quality: 1 });
            if (result.didCancel) return;
            if (result.errorCode) {
                Alert.alert('Error', result.errorMessage ?? 'Could not open gallery');
                return;
            }
            const asset = result.assets?.[0];
            if (!asset?.uri) return;
            nav.navigate('Processing', {
                videoUri: asset.uri,
                videoName: asset.fileName ?? `video_${Date.now()}.mp4`,
            });
        } catch (e) {
            console.error('Import button error:', e);
            Alert.alert('Error opening gallery', String(e));
        }
    };

    const scanY = scanAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 150] });

    return (
        <View style={[styles.container, { paddingTop: insets.top + 16 }]}>
            {/* Top bar */}
            <View style={styles.topBar}>
                <Text style={styles.appName}>VIDEOPDF</Text>
                <TouchableOpacity style={styles.historyBtn} onPress={() => nav.navigate('History')}>
                    <Text style={styles.historyBtnText}>History</Text>
                </TouchableOpacity>
            </View>

            <Animated.View style={[styles.content, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
                {/* Document icon */}
                <View style={styles.docWrap}>
                    <View style={styles.docPage}>
                        <Animated.View style={[styles.scanLine, { transform: [{ translateY: scanY }] }]} />
                        <View style={styles.docFold} />
                        {[0, 1, 2, 3].map(i => (
                            <View key={i} style={[styles.docLine, { width: i === 3 ? '55%' : '85%', top: 38 + i * 24 }]} />
                        ))}
                    </View>
                    <View style={styles.camBadge}>
                        <View style={styles.camLens} />
                    </View>
                </View>

                {/* Headline */}
                <Text style={styles.title}>Video to PDF{'\n'}in Seconds</Text>
                <Text style={styles.subtitle}>
                    Record or import a video of any document.{'\n'}
                    The CV pipeline selects the sharpest frames,{'\n'}
                    fixes perspective, and exports a clean PDF.
                </Text>

                {/* Server status */}
                <View style={[styles.statusPill, serverOk === false && styles.statusPillError]}>
                    <View style={[
                        styles.statusDot,
                        serverOk === true && styles.dotOk,
                        serverOk === false && styles.dotError,
                        serverOk === null && styles.dotUnknown,
                    ]} />
                    <Text style={styles.statusText}>
                        {serverOk === null
                            ? 'Checking server…'
                            : serverOk
                                ? 'Backend connected'
                                : 'Backend unreachable — update IP in api.ts'}
                    </Text>
                </View>

                {/* Buttons */}
                <TouchableOpacity style={styles.primaryBtn} onPress={handleRecord} activeOpacity={0.85}>
                    <View style={styles.btnRow}>
                        <View style={styles.recDot} />
                        <Text style={styles.primaryBtnText}>Record Document</Text>
                    </View>
                </TouchableOpacity>

                <TouchableOpacity style={styles.secondaryBtn} onPress={handleImport} activeOpacity={0.85}>
                    <Text style={styles.secondaryBtnText}>↑  Import from Gallery</Text>
                </TouchableOpacity>

                {/* Feature tags */}
                <View style={styles.tagRow}>
                    {['Sharpness Scoring', 'Perspective Correction', 'Wiener Deblur', 'Shadow Removal'].map(t => (
                        <View key={t} style={styles.tag}>
                            <Text style={styles.tagText}>{t}</Text>
                        </View>
                    ))}
                </View>
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: 24 },
    topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28 },
    appName: { fontSize: 13, letterSpacing: 5, color: Colors.accent, fontWeight: '700' },
    historyBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
    historyBtnText: { color: Colors.textSecondary, fontSize: 13 },
    content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 },
    docWrap: { width: 130, height: 160, position: 'relative', marginBottom: 8 },
    docPage: {
        width: 100, height: 138, backgroundColor: Colors.backgroundCard,
        borderWidth: 1.5, borderColor: Colors.accentBorder, borderRadius: 6,
        overflow: 'hidden', position: 'absolute', left: 0, top: 12,
    },
    scanLine: { position: 'absolute', left: 0, right: 0, height: 1.5, backgroundColor: Colors.accent },
    docFold: {
        position: 'absolute', top: 0, right: 0, width: 22, height: 22,
        backgroundColor: Colors.accentDim, borderBottomLeftRadius: 5,
        borderBottomWidth: 1, borderLeftWidth: 1, borderColor: Colors.accentBorder,
    },
    docLine: { position: 'absolute', left: 10, height: 2, backgroundColor: Colors.border },
    camBadge: {
        position: 'absolute', right: 0, bottom: 8,
        width: 44, height: 44, borderRadius: 22,
        backgroundColor: Colors.accent,
        justifyContent: 'center', alignItems: 'center',
    },
    camLens: { width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.background, borderWidth: 3, borderColor: Colors.border },
    title: { fontSize: 32, fontWeight: '800', color: Colors.white, textAlign: 'center', lineHeight: 40 },
    subtitle: { fontSize: 14, color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },
    statusPill: {
        flexDirection: 'row', alignItems: 'center', gap: 8,
        paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20,
        borderWidth: 1, borderColor: Colors.accentBorder, backgroundColor: Colors.accentDim,
    },
    statusPillError: { borderColor: Colors.danger + '50', backgroundColor: Colors.danger + '10' },
    statusDot: { width: 7, height: 7, borderRadius: 4 },
    dotOk: { backgroundColor: Colors.accent },
    dotError: { backgroundColor: Colors.danger },
    dotUnknown: { backgroundColor: '#666' },
    statusText: { fontSize: 12, color: Colors.textSecondary },
    primaryBtn: {
        width: '100%', backgroundColor: Colors.accent,
        borderRadius: 14, paddingVertical: 17,
        alignItems: 'center',
    },
    btnRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    recDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: Colors.danger },
    primaryBtnText: { fontSize: 16, fontWeight: '700', color: Colors.background },
    secondaryBtn: {
        width: '100%', borderWidth: 1.5, borderColor: Colors.border,
        borderRadius: 14, paddingVertical: 16, alignItems: 'center',
        backgroundColor: Colors.cardBg,
    },
    secondaryBtnText: { fontSize: 15, fontWeight: '600', color: Colors.textSecondary },
    tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', paddingBottom: 20 },
    tag: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, backgroundColor: Colors.cardBg, borderWidth: 1, borderColor: Colors.border },
    tagText: { fontSize: 11, color: Colors.textMuted },
});