export type RootStackParamList = {
    Home: undefined;
    Camera: undefined;
    Processing: {
        videoUri: string;
        videoName: string;
    };
    Result: {
        pdfUri: string;
        pdfName: string;
        stats: ProcessingStats;
    };
    History: undefined;
};

export interface ProcessingStats {
    totalFrames: number;
    selectedFrames: number;
    pagesDetected: number;
    processingTime: number;
    avgSharpness: number;
    avgPsnr: number;
}

export interface JobStatus {
    jobId: string;
    status:
    | 'queued'
    | 'extracting'
    | 'scoring'
    | 'processing'
    | 'compiling'
    | 'done'
    | 'error';
    progress: number;
    currentStep: string;
    stats?: {
        totalFrames?: number;
        selectedFrames?: number;
        rejectedFrames?: number;
        pagesDetected?: number;
        processingTime?: number;
        avgSharpnessBefore?: number;
        avgSharpnessAfter?: number;
        avgPsnr?: number;
        frames_extracted?: number;
        frames_selected?: number;
        pages_in_pdf?: number;
        pages_warped?: number;
        processing_time?: number;
        mean_composite_score?: number;
    };
    error?: string;
}