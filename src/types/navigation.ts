/**
 * src/types/navigation.ts
 * -----------------------
 * Central place for all React Navigation type definitions.
 * Import RootStackParamList anywhere you need typed useNavigation / useRoute.
 */

export interface ProcessingStats {
    totalFrames: number;
    selectedFrames: number;
    pagesDetected: number;
    processingTime: number;
    avgSharpness: number;
    avgPsnr: number;
}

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