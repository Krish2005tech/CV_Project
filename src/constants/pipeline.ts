export const PIPELINE_STAGES = [
    { key: 'extracting', label: 'Extracting Frames', icon: '🎞' },
    { key: 'scoring', label: 'Feature-Aware Scoring', icon: '📊' },
    { key: 'processing', label: 'Perspective & Deblur', icon: '🔬' },
    { key: 'compiling', label: 'Compiling PDF', icon: '📄' },
];

export const DEFAULT_CONFIG = {
    deblurMethod: 'wiener' as const,
    topKFramesPerCluster: 5,
    extractionFps: 5,
};