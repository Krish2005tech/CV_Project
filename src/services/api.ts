// IMPORTANT: Change this to your computer's local IP address
// Find it with: ipconfig (Windows) or ifconfig (Mac/Linux)
// Your phone and computer must be on the same WiFi network
const BASE_URL = 'http://172.31.78.36:8000';

export interface PipelineConfig {
    extractionFps?: number;
    topKFramesPerCluster?: number;
    deblurMethod?: 'wiener' | 'tv' | 'unsharp' | 'none';
    pdfDpi?: number;
}

import { JobStatus } from '../navigation/types';

export const ApiService = {
    async ping(): Promise<boolean> {
        try {
            const controller = new AbortController();
            const id = setTimeout(() => controller.abort(), 3000);
            const res = await fetch(`${BASE_URL}/health`, {
                signal: controller.signal,
            });
            clearTimeout(id);
            return res.ok;
        } catch {
            return false;
        }
    },

    async submitVideo(
        videoUri: string,
        videoName: string,
        config: PipelineConfig = {},
        onUploadProgress?: (pct: number) => void,
    ): Promise<string> {
        const formData = new FormData();
        formData.append('video', {
            uri: videoUri,
            name: videoName,
            type: 'video/mp4',
        } as any);
        formData.append('config', JSON.stringify(config));

        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', `${BASE_URL}/process`);
            xhr.setRequestHeader('Accept', 'application/json');

            if (onUploadProgress) {
                xhr.upload.onprogress = e => {
                    if (e.lengthComputable) {
                        onUploadProgress(Math.round((e.loaded / e.total) * 100));
                    }
                };
            }

            xhr.onload = () => {
                if (xhr.status === 200) {
                    const res = JSON.parse(xhr.responseText);
                    resolve(res.job_id);
                } else {
                    reject(new Error(`Upload failed with status ${xhr.status}`));
                }
            };
            xhr.onerror = () => reject(new Error('Network error during upload'));
            xhr.send(formData);
        });
    },

    async getJobStatus(jobId: string): Promise<JobStatus> {
        const res = await fetch(`${BASE_URL}/status/${jobId}`);
        if (!res.ok) throw new Error('Failed to fetch job status');
        const data = await res.json();
        return {
            jobId: data.job_id,
            status: data.status,
            progress: data.progress,
            currentStep: data.current_step,
            stats: data.stats,
            error: data.error,
        };
    },

    getPdfUrl(jobId: string): string {
        return `${BASE_URL}/download/${jobId}`;
    },

    async cancelJob(jobId: string): Promise<void> {
        await fetch(`${BASE_URL}/cancel/${jobId}`, { method: 'POST' });
    },
};