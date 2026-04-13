import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, StyleSheet } from 'react-native';
import { Colors } from '../constants/colors';

interface Stage {
    key: string;
    label: string;
    icon: string;
}

type Status = 'pending' | 'active' | 'done';

interface Props {
    stage: Stage;
    status: Status;
}

export default function StageRow({ stage, status }: Props) {
    const pulse = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (status === 'active') {
            Animated.loop(
                Animated.sequence([
                    Animated.timing(pulse, { toValue: 1.12, duration: 600, useNativeDriver: true }),
                    Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
                ]),
            ).start();
        } else {
            pulse.stopAnimation();
            pulse.setValue(1);
        }
    }, [status]);

    return (
        <View style={[styles.row, status === 'active' && styles.rowActive]}>
            <Animated.View style={[styles.iconWrap, { transform: [{ scale: pulse }] }]}>
                <Text style={styles.icon}>{stage.icon}</Text>
            </Animated.View>
            <Text
                style={[
                    styles.label,
                    status === 'done' && styles.labelDone,
                    status === 'active' && styles.labelActive,
                ]}>
                {stage.label}
            </Text>
            <Text style={styles.check}>
                {status === 'done' ? '✓' : status === 'active' ? '…' : ''}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 10,
        backgroundColor: Colors.cardBg,
    },
    rowActive: {
        backgroundColor: Colors.accentDim,
        borderWidth: 1,
        borderColor: Colors.accentBorder,
    },
    iconWrap: {
        width: 32, height: 32, borderRadius: 16,
        backgroundColor: Colors.border,
        justifyContent: 'center', alignItems: 'center',
    },
    icon: { fontSize: 16 },
    label: { flex: 1, color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
    labelActive: { color: Colors.accent },
    labelDone: { color: Colors.textSecondary },
    check: { color: Colors.accent, fontSize: 14, fontWeight: '800' },
});