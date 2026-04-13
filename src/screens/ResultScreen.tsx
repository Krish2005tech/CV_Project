import React, { useState, useEffect, useRef } from 'react';
import {
    View, Text, TouchableOpacity, StyleSheet,
    ScrollView, Alert, Animated, ActivityIndicator,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Pdf from 'react-native-pdf';
import ReactNativeBlobUtil from 'react-native-blob-util';
import Share from 'react-native-share';
import { RootStackParamList } from '../navigation/types';
import { Colors } from '../constants/colors';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Result'>;
type Route = RouteProp<RootStackParamList, 'Result'>;

export default function ResultScreen() {
    const nav = useNavigation<Nav>();
    const route = useRoute<Route>();
    const insets = useSafeAreaInsets();
    const { pdfUri, pdfName, stats } = route.params;
    const [tab, setTab] = useState<'preview' | 'stats'>('preview');
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(0);
    const [localPdfUri, setLocalPdfUri] = useState<string | null>(null);
    const [pdfLoading, setPdfLoading] = useState(true);
    const [pdfError, setPdfError] = useState<string | null>(null);
    const [reloadToken, setReloadToken] = useState(0);
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const safePdfFileName = (pdfName || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.pdf$/i, '') + '.pdf';

    useEffect(() => {
        Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
    }, []);

    useEffect(() => {
        let cancelled = false;

        const downloadPdfForPreview = async () => {
            setPdfLoading(true);
            setPdfError(null);

            try {
                const targetPath = `${ReactNativeBlobUtil.fs.dirs.CacheDir}/${Date.now()}_${safePdfFileName}`;

                const res = await ReactNativeBlobUtil.config({ path: targetPath, fileCache: false }).fetch('GET', pdfUri);
                const status = res.info().status;
                if (status < 200 || status >= 300) {
                    throw new Error(`Download failed with status ${status}`);
                }

                const downloadedPath = res.path();
                const stat = await ReactNativeBlobUtil.fs.stat(downloadedPath);
                const size = Number(stat.size ?? 0);
                if (!size) {
                    throw new Error('Downloaded PDF is empty');
                }

                if (!cancelled) {
                    setLocalPdfUri(`file://${downloadedPath}`);
                }
            } catch (e: any) {
                if (!cancelled) {
                    setLocalPdfUri(null);
                    setPdfError(e?.message ?? 'Failed to download PDF preview');
                }
            } finally {
                if (!cancelled) {
                    setPdfLoading(false);
                }
            }
        };

        downloadPdfForPreview();

        return () => {
            cancelled = true;
        };
    }, [pdfUri, pdfName, reloadToken]);

    const handleShare = async () => {
        try {
            if (pdfLoading) {
                Alert.alert('Please wait', 'PDF is still loading. Try again in a moment.');
                return;
            }

            const sourceUri = localPdfUri ?? pdfUri;
            if (!sourceUri) throw new Error('No PDF available to share');

            if (sourceUri.startsWith('file://')) {
                const localPath = sourceUri.replace('file://', '');
                const stat = await ReactNativeBlobUtil.fs.stat(localPath);
                const size = Number(stat.size ?? 0);
                if (!size) throw new Error('Cannot share empty document');
            }

            await Share.open({
                url: sourceUri,
                type: 'application/pdf',
                filename: safePdfFileName,
                title: pdfName,
                failOnCancel: false,
            });
        } catch (e: any) {
            Alert.alert('Share failed', e?.message ?? 'Could not share PDF');
        }
    };

    const handleDownload = async () => {
        try {
            await ReactNativeBlobUtil.config({
                addAndroidDownloads: {
                    useDownloadManager: true,
                    notification: true,
                    title: safePdfFileName,
                    description: 'Downloading generated PDF',
                    mime: 'application/pdf',
                    mediaScannable: true,
                },
            }).fetch('GET', pdfUri);

            Alert.alert('Download started', 'PDF is being saved to your Downloads folder.');
        } catch (e: any) {
            Alert.alert('Download failed', e?.message ?? 'Could not download PDF');
        }
    };

    return (
        <Animated.View style={[styles.container, { opacity: fadeAnim, paddingTop: insets.top }]}>
            {/* Top bar */}
            <View style={styles.topBar}>
                <TouchableOpacity onPress={() => nav.navigate('Home')}>
                    <Text style={styles.linkText}>⌂ Home</Text>
                </TouchableOpacity>
                <Text style={styles.topTitle} numberOfLines={1}>{pdfName}</Text>
                <TouchableOpacity onPress={handleShare}>
                    <Text style={[styles.linkText, { color: Colors.accent }]}>Share</Text>
                </TouchableOpacity>
            </View>

            {/* Success banner */}
            <View style={styles.banner}>
                <View style={styles.bannerIcon}><Text style={styles.bannerIconText}>✓</Text></View>
                <View>
                    <Text style={styles.bannerTitle}>PDF Generated!</Text>
                    <Text style={styles.bannerSub}>
                        {stats.pagesDetected} page{stats.pagesDetected !== 1 ? 's' : ''} · {stats.processingTime.toFixed(1)}s
                    </Text>
                </View>
            </View>

            {/* Tabs */}
            <View style={styles.tabs}>
                <TouchableOpacity style={[styles.tab, tab === 'preview' && styles.tabActive]} onPress={() => setTab('preview')}>
                    <Text style={[styles.tabText, tab === 'preview' && styles.tabTextActive]}>Preview</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tab, tab === 'stats' && styles.tabActive]} onPress={() => setTab('stats')}>
                    <Text style={[styles.tabText, tab === 'stats' && styles.tabTextActive]}>Stats</Text>
                </TouchableOpacity>
            </View>

            {/* Content */}
            {tab === 'preview' ? (
                <View style={{ flex: 1 }}>
                    {pdfLoading ? (
                        <View style={styles.pdfStateWrap}>
                            <ActivityIndicator size="large" color={Colors.accent} />
                            <Text style={styles.pdfStateText}>Loading PDF preview...</Text>
                        </View>
                    ) : pdfError ? (
                        <View style={styles.pdfStateWrap}>
                            <Text style={styles.pdfErrorText}>Could not load PDF: {pdfError}</Text>
                            <TouchableOpacity style={styles.retryBtn} onPress={() => setReloadToken(v => v + 1)}>
                                <Text style={styles.retryBtnText}>Retry Download</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <Pdf
                            source={{ uri: localPdfUri ?? pdfUri, cache: false }}
                            style={styles.pdf}
                            onLoadComplete={n => {
                                setTotalPages(n);
                                setPdfError(null);
                            }}
                            onPageChanged={p => setPage(p)}
                            enablePaging
                            horizontal
                            onError={err => {
                                const msg = typeof err === 'string' ? err : JSON.stringify(err);
                                setPdfError(msg);
                                console.warn('PDF err:', err);
                            }}
                        />
                    )}
                    {totalPages > 0 && (
                        <View style={styles.pageIndicator}>
                            <Text style={styles.pageIndicatorText}>{page} / {totalPages}</Text>
                        </View>
                    )}
                </View>
            ) : (
                <ScrollView contentContainerStyle={styles.statsContent}>
                    {[
                        { label: 'Total Frames', value: stats.totalFrames },
                        { label: 'Selected Frames', value: stats.selectedFrames },
                        { label: 'Rejected Frames', value: stats.totalFrames - stats.selectedFrames },
                        { label: 'Pages Detected', value: stats.pagesDetected },
                        { label: 'Processing Time', value: `${stats.processingTime.toFixed(1)}s` },
                        { label: 'Avg Sharpness', value: stats.avgSharpness.toFixed(3) },
                        { label: 'Avg PSNR', value: `${stats.avgPsnr.toFixed(1)} dB` },
                        { label: 'Selection Rate', value: `${Math.round((stats.selectedFrames / Math.max(stats.totalFrames, 1)) * 100)}%` },
                    ].map(item => (
                        <View key={item.label} style={styles.statRow}>
                            <Text style={styles.statLabel}>{item.label}</Text>
                            <Text style={styles.statValue}>{item.value}</Text>
                        </View>
                    ))}
                </ScrollView>
            )}

            {/* Footer */}
            <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
                <TouchableOpacity style={styles.primaryBtn} onPress={handleDownload} activeOpacity={0.85}>
                    <Text style={styles.primaryBtnText}>↓  Download PDF</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondaryBtn} onPress={handleShare} activeOpacity={0.85}>
                    <Text style={styles.secondaryBtnText}>⬆  Export / Share PDF</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.tertiaryBtn} onPress={() => nav.navigate('Home')} activeOpacity={0.85}>
                    <Text style={styles.tertiaryBtnText}>Scan Another Document</Text>
                </TouchableOpacity>
            </View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.background },
    topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderColor: Colors.border },
    topTitle: { flex: 1, color: Colors.white, fontSize: 13, fontWeight: '600', textAlign: 'center', marginHorizontal: 10 },
    linkText: { color: Colors.textSecondary, fontSize: 14 },
    banner: { flexDirection: 'row', alignItems: 'center', gap: 14, margin: 16, padding: 16, backgroundColor: Colors.accentDim, borderRadius: 14, borderWidth: 1, borderColor: Colors.accentBorder },
    bannerIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.accent, justifyContent: 'center', alignItems: 'center' },
    bannerIconText: { color: Colors.background, fontWeight: '800', fontSize: 18 },
    bannerTitle: { color: Colors.white, fontSize: 15, fontWeight: '700' },
    bannerSub: { color: Colors.textSecondary, fontSize: 12, marginTop: 2 },
    tabs: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 8, backgroundColor: Colors.cardBg, borderRadius: 10, padding: 4 },
    tab: { flex: 1, paddingVertical: 9, borderRadius: 8, alignItems: 'center' },
    tabActive: { backgroundColor: Colors.accentDim },
    tabText: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
    tabTextActive: { color: Colors.accent },
    pdf: { flex: 1, backgroundColor: Colors.backgroundCard },
    pdfStateWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, paddingHorizontal: 24 },
    pdfStateText: { color: Colors.textSecondary, fontSize: 14 },
    pdfErrorText: { color: Colors.danger, fontSize: 13, textAlign: 'center' },
    retryBtn: { marginTop: 6, borderWidth: 1, borderColor: Colors.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
    retryBtnText: { color: Colors.accent, fontWeight: '700', fontSize: 13 },
    pageIndicator: { position: 'absolute', bottom: 12, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#000000aa', borderRadius: 20 },
    pageIndicatorText: { color: Colors.white, fontSize: 13 },
    statsContent: { padding: 16, gap: 2 },
    statRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderColor: Colors.border },
    statLabel: { color: Colors.textSecondary, fontSize: 14 },
    statValue: { color: Colors.white, fontSize: 15, fontWeight: '700' },
    footer: { padding: 16, gap: 10, borderTopWidth: 1, borderColor: Colors.border },
    primaryBtn: { backgroundColor: Colors.accent, borderRadius: 14, paddingVertical: 17, alignItems: 'center' },
    primaryBtnText: { color: Colors.background, fontWeight: '800', fontSize: 15 },
    secondaryBtn: { borderWidth: 1.5, borderColor: Colors.border, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
    secondaryBtnText: { color: Colors.textSecondary, fontWeight: '600', fontSize: 14 },
    tertiaryBtn: { borderWidth: 1.5, borderColor: Colors.border, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
    tertiaryBtnText: { color: Colors.textSecondary, fontWeight: '600', fontSize: 14 },
});