import { useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface HistoryItem {
    id: string;
    pdfName: string;
    pdfUri: string;
    date: string;
    pages: number;
    processingTime: number;
}

const KEY = 'pdf_history';

export function useHistory() {
    const [items, setItems] = useState<HistoryItem[]>([]);

    const load = useCallback(async () => {
        const raw = await AsyncStorage.getItem(KEY);
        setItems(raw ? JSON.parse(raw) : []);
    }, []);

    const add = useCallback(async (item: HistoryItem) => {
        const raw = await AsyncStorage.getItem(KEY);
        const existing: HistoryItem[] = raw ? JSON.parse(raw) : [];
        const updated = [item, ...existing];
        await AsyncStorage.setItem(KEY, JSON.stringify(updated));
        setItems(updated);
    }, []);

    const clear = useCallback(async () => {
        await AsyncStorage.removeItem(KEY);
        setItems([]);
    }, []);

    return { items, load, add, clear };
}