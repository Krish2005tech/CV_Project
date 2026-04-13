import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, FlatList, StyleSheet, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHistory } from '../hooks/useHistory';
import { Colors } from '../constants/colors';

export default function HistoryScreen() {
    const nav = useNavigation();
    const insets = useSafeAreaInsets();
    const { items, load, clear } = useHistory();

    useEffect(() => { load(); }, []);

    const handleClear = () => {
        Alert.alert('Clear History', 'Remove all past conversions?', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Clear', style: 'destructive', onPress: clear },
        ]);
    };

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <View style={styles.topBar}>
                <TouchableOpacity onPress={() => nav.goBack()}>
                    <Text style={styles.linkText}>← Back</Text>
                </TouchableOpacity>
                <Text style={styles.topTitle}>History</Text>
                {items.length > 0
                    ? <TouchableOpacity onPress={handleClear}><Text style={styles.clearText}>Clear</Text></TouchableOpacity>
                    : <View style={{ width: 48 }} />}
            </View>

            {items.length === 0 ? (
                <View style={styles.empty}>
                    <Text style={{ fontSize: 48 }}>📭</Text>
                    <Text style={styles.emptyTitle}>No conversions yet</Text>
                    <Text style={styles.emptyText}>Your past PDFs will appear here</Text>
                </View>
            ) : (
                <FlatList
                    data={items}
                    keyExtractor={i => i.id}
                    contentContainerStyle={{ padding: 16, gap: 12 }}
                    renderItem={({ item }) => (
                        <View style={styles.card}>
                            <View style={styles.cardIcon}><Text style={{ fontSize: 22 }}>📄</Text></View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.cardName} numberOfLines={1}>{item.pdfName}</Text>
                                <Text style={styles.cardMeta}>{item.pages} pages · {item.processingTime.toFixed(1)}s · {item.date}</Text>
                            </View>
                        </View>
                    )}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.background },
    topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingVertical: 16, borderBottomWidth: 1, borderColor: Colors.border },
    topTitle: { fontSize: 16, fontWeight: '700', color: Colors.white },
    linkText: { color: Colors.accent, fontSize: 15 },
    clearText: { color: Colors.danger, fontSize: 14 },
    empty: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
    emptyTitle: { color: Colors.white, fontSize: 20, fontWeight: '700' },
    emptyText: { color: Colors.textMuted, fontSize: 14 },
    card: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: Colors.cardBg, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: Colors.border },
    cardIcon: { width: 44, height: 44, borderRadius: 10, backgroundColor: Colors.accentDim, justifyContent: 'center', alignItems: 'center' },
    cardName: { color: Colors.white, fontSize: 14, fontWeight: '600', marginBottom: 4 },
    cardMeta: { color: Colors.textMuted, fontSize: 12 },
});