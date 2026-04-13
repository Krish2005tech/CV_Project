import { useEffect, useRef, useState } from 'react';
import { ApiService } from '../services/api';
import { JobStatus } from '../navigation/types';

export function useJobPolling(jobId: string | null, intervalMs = 1500) {
    const [status, setStatus] = useState<JobStatus | null>(null);
    const [error, setError] = useState<string | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    useEffect(() => {
        if (!jobId) return;

        timerRef.current = setInterval(async () => {
            try {
                const s = await ApiService.getJobStatus(jobId);
                setStatus(s);
                if (s.status === 'done' || s.status === 'error') {
                    clearInterval(timerRef.current!);
                    if (s.status === 'error') setError(s.error ?? 'Unknown error');
                }
            } catch (e: any) {
                clearInterval(timerRef.current!);
                setError(e.message);
            }
        }, intervalMs);

        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [jobId]);

    return { status, error };
}