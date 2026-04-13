import React, { useEffect, useRef, useState } from 'react';
import {
    View, Text, TouchableOpacity, StyleSheet,
    ScrollView, Alert, Platform,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../navigation/types';
import { Colors } from '../constants/colors';
import { PIPELINE_STAGES, DEFAULT_CONFIG } from '../constants/pipeline';
import { ApiService, PipelineConfig } from '../services/api';
import { useJobPolling } from '../hooks/useJobPolling';
import SpinnerRing from '../components/SpinnerRing';
import ProgressBar from '../components/ProgressBar';
import StageRow from '../components/StageRow';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Processing'>;
type Route = RouteProp<RootStackParamList, 'Processing'>;

type DeblurMethod = 'wiener' | 'tv' | 'unsharp' | 'none';

export default function ProcessingScreen() {
    const nav = useNavigation<Nav>();
    const route = useRoute<Route>();
    const insets = useSafeAreaInsets();
    const { videoUri, videoName } = route.params;

    const [phase, setPhase] = useState<'config' | 'uploading' | 'processing' | 'error'>('config');
    const [uploadPct, setUploadPct] = useState(0);
    const [jobId, setJobId] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState('');
    const [deblurMethod, setDeblurMethod] = useState<DeblurMethod>(DEFAULT_CONFIG.deblurMethod);
    const [topK, setTopK] = useState(DEFAULT_CONFIG.topKFramesPerCluster);
    const [fps, setFps] = useState(DEFAULT_CONFIG.extractionFps);
    const jobIdRef = useRef<string | null>(null);
    const startedAtRef = useRef<number>(0);

    const { status, error: pollError } = useJobPolling(jobId);

    const numFrom = (src: any, ...keys: string[]): number => {
        for (const k of keys) {
            const v = src?.[k];
            if (typeof v === 'number' && Number.isFinite(v)) return v;
        }
        return 0;
    };

    useEffect(() => {
        if (!status) return;
        if (status.status === 'done') {
            const s = status.stats as any;
            const elapsedSec = startedAtRef.current ? (Date.now() - startedAtRef.current) / 1000 : 0;
            const processingTime = numFrom(s, 'processingTime', 'processing_time') || elapsedSec;
            nav.replace('Result', {
                pdfUri: ApiService.getPdfUrl(jobId!),
                pdfName: videoName.replace(/\.[^.]+$/, '') + '_document.pdf',
                stats: {
                    totalFrames: numFrom(s, 'totalFrames', 'frames_extracted'),
                    selectedFrames: numFrom(s, 'selectedFrames', 'frames_selected'),
                    pagesDetected: numFrom(s, 'pagesDetected', 'pages_in_pdf', 'pages_warped'),
                    processingTime,
                    avgSharpness: numFrom(s, 'avgSharpnessAfter', 'avgSharpnessBefore', 'mean_composite_score'),
                    avgPsnr: numFrom(s, 'avgPsnr'),
                },
            });
        }
    }, [status]);

    useEffect(() => {
        if (pollError) {
            setErrorMsg(pollError);
            setPhase('error');
        }
    }, [pollError]);

    const startProcessing = async () => {
        try {
            setPhase('uploading');
            setUploadPct(0);
            startedAtRef.current = Date.now();

            const config: PipelineConfig = { deblurMethod, topKFramesPerCluster: topK, extractionFps: fps };
            const id = await ApiService.submitVideo(videoUri, videoName, config, setUploadPct);
            jobIdRef.current = id;
            setJobId(id);
            setPhase('processing');
        } catch (e: any) {
            setErrorMsg(e.message ?? 'Upload failed');
            setPhase('error');
        }
    };

    const handleCancel = async () => {
        if (jobIdRef.current) await ApiService.cancelJob(jobIdRef.current).catch(() => { });
        nav.goBack();
    };

    const activeIdx = PIPELINE_STAGES.findIndex(s => s.key === status?.status);
    const progress = phase === 'uploading' ? uploadPct : (status?.progress ?? 0);
    const liveStats = status?.stats as any;
    const liveTotalFrames = numFrom(liveStats, 'totalFrames', 'frames_extracted');
    const liveSelectedFrames = numFrom(liveStats, 'selectedFrames', 'frames_selected');
    const livePages = numFrom(liveStats, 'pagesDetected', 'pages_in_pdf', 'pages_warped');

    // ── CONFIG ──────────────────────────────────────────────────────────────────
    if (phase === 'config') {
        return (
            <View style={[styles.container, { paddingTop: insets.top }]}>
                <View style={styles.topBar}>
                    <TouchableOpacity onPress={() => nav.goBack()}>
                        <Text style={styles.linkText}>← Back</Text>
                    </TouchableOpacity>
                    <Text style={styles.topTitle}>Configure</Text>
                    <View style={{ width: 60 }} />
                </View>

                <ScrollView contentContainerStyle={styles.configContent}>
                    <View style={styles.videoChip}>
                        <Text style={styles.videoChipLabel}>📹  {videoName}</Text>
                    </View>

                    <Text style={styles.sectionLabel}>Deblur Method</Text>
                    <View style={styles.optGroup}>
                        {(['wiener', 'tv', 'unsharp', 'none'] as DeblurMethod[]).map(m => (
                            <TouchableOpacity key={m} style={[styles.opt, deblurMethod === m && styles.optActive]} onPress={() => setDeblurMethod(m)}>
                                <Text style={[styles.optText, deblurMethod === m && styles.optTextActive]}>
                                    {m === 'wiener' ? 'Wiener ★' : m === 'tv' ? 'Total Variation' : m === 'unsharp' ? 'Unsharp Mask' : 'None'}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    <Text style={styles.sectionLabel}>Top-K Frames per Page</Text>
                    <View style={styles.optGroup}>
                        {[3, 5, 7, 9].map(k => (
                            <TouchableOpacity key={k} style={[styles.opt, topK === k && styles.optActive]} onPress={() => setTopK(k)}>
                                <Text style={[styles.optText, topK === k && styles.optTextActive]}>{k} frames</Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    <Text style={styles.sectionLabel}>Extraction FPS</Text>
                    <View style={styles.optGroup}>
                        {[2, 5, 10, 15].map(f => (
                            <TouchableOpacity key={f} style={[styles.opt, fps === f && styles.optActive]} onPress={() => setFps(f)}>
                                <Text style={[styles.optText, fps === f && styles.optTextActive]}>{f} fps</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </ScrollView>

                <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
                    <TouchableOpacity style={styles.primaryBtn} onPress={startProcessing} activeOpacity={0.85}>
                        <Text style={styles.primaryBtnText}>Start Processing →</Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    // ── ERROR ───────────────────────────────────────────────────────────────────
    if (phase === 'error') {
        return (
            <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
                <Text style={{ fontSize: 48, marginBottom: 16 }}>⚠️</Text>
                <Text style={styles.errorTitle}>Processing Failed</Text>
                <Text style={styles.errorMsg}>{errorMsg}</Text>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => { setPhase('config'); setErrorMsg(''); }}>
                    <Text style={styles.primaryBtnText}>Try Again</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => nav.goBack()}>
                    <Text style={[styles.linkText, { marginTop: 12 }]}>← Back to Home</Text>
                </TouchableOpacity>
            </View>
        );
    }

    // ── UPLOADING / PROCESSING ──────────────────────────────────────────────────
    const stepLabel = phase === 'uploading'
        ? `Uploading… ${uploadPct}%`
        : (status?.currentStep ?? 'Processing…');

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <View style={styles.topBar}>
                <TouchableOpacity onPress={handleCancel}>
                    <Text style={[styles.linkText, { color: Colors.danger }]}>Cancel</Text>
                </TouchableOpacity>
                <Text style={styles.topTitle}>Processing</Text>
                <View style={{ width: 60 }} />
            </View>

            <View style={[styles.center, { flex: 1, paddingHorizontal: 28, gap: 20 }]}>
                <SpinnerRing size={72} />
                <Text style={styles.stepLabel}>{stepLabel}</Text>
                <ProgressBar progress={progress} />
                <Text style={styles.progressPct}>{progress}%</Text>

                <View style={{ width: '100%', gap: 8 }}>
                    {PIPELINE_STAGES.map((stage, i) => {
                        const st = activeIdx < 0 ? 'pending' : i < activeIdx ? 'done' : i === activeIdx ? 'active' : 'pending';
                        return <StageRow key={stage.key} stage={stage} status={st} />;
                    })}
                </View>

                {status?.stats && (
                    <View style={styles.statsRow}>
                        <View style={styles.statChip}><Text style={styles.statVal}>{liveTotalFrames}</Text><Text style={styles.statKey}>frames</Text></View>
                        <View style={styles.statChip}><Text style={styles.statVal}>{liveSelectedFrames}</Text><Text style={styles.statKey}>selected</Text></View>
                        <View style={styles.statChip}><Text style={styles.statVal}>{livePages}</Text><Text style={styles.statKey}>pages</Text></View>
                    </View>
                )}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.background },
    center: { justifyContent: 'center', alignItems: 'center' },
    topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingVertical: 16, borderBottomWidth: 1, borderColor: Colors.border },
    topTitle: { fontSize: 16, fontWeight: '700', color: Colors.white },
    linkText: { color: Colors.accent, fontSize: 15 },
    configContent: { padding: 24, gap: 4 },
    videoChip: { backgroundColor: Colors.cardBg, borderRadius: 10, padding: 14, marginBottom: 20 },
    videoChipLabel: { color: Colors.textSecondary, fontSize: 13 },
    sectionLabel: { fontSize: 12, color: Colors.accent, fontWeight: '700', letterSpacing: 1.5, marginTop: 16, marginBottom: 10 },
    optGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    opt: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.cardBg },
    optActive: { borderColor: Colors.accent, backgroundColor: Colors.accentDim },
    optText: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
    optTextActive: { color: Colors.accent },
    footer: { padding: 20, borderTopWidth: 1, borderColor: Colors.border },
    primaryBtn: { backgroundColor: Colors.accent, borderRadius: 14, paddingVertical: 17, alignItems: 'center' },
    primaryBtnText: { color: Colors.background, fontSize: 16, fontWeight: '800' },
    stepLabel: { color: Colors.textSecondary, fontSize: 14, textAlign: 'center' },
    progressPct: { color: Colors.accent, fontSize: 13, fontWeight: '700', alignSelf: 'flex-end' },
    statsRow: { flexDirection: 'row', gap: 12, width: '100%' },
    statChip: { flex: 1, backgroundColor: Colors.cardBg, borderRadius: 10, padding: 12, alignItems: 'center', gap: 4 },
    statVal: { color: Colors.white, fontSize: 22, fontWeight: '800' },
    statKey: { color: Colors.textMuted, fontSize: 11 },
    errorTitle: { color: Colors.danger, fontSize: 22, fontWeight: '800', marginBottom: 12 },
    errorMsg: { color: Colors.textSecondary, fontSize: 14, textAlign: 'center', marginBottom: 24, paddingHorizontal: 20 },
});