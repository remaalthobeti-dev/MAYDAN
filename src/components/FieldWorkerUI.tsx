import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

export const C = {
  green: '#103D35',
  card: '#194A40',
  ivory: '#F3F0E7',
  gold: '#D5B979',
  muted: '#C5D1CB',
  border: '#42665B',
  red: '#E6B8B8',
};

export function Page({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <SafeAreaView style={s.screen}>
      <View style={s.header}>
        <Pressable onPress={() => router.back()} style={s.back}><Text style={s.backText}>رجوع</Text></Pressable>
        <Text style={s.heading}>{title}</Text>
      </View>
      {children}
    </SafeAreaView>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  return <View style={s.card}>{children}</View>;
}

export function Txt({ children, style }: { children: React.ReactNode; style?: any }) {
  return <Text style={[s.text, style]}>{children}</Text>;
}

export function Action({ title, onPress, disabled = false, secondary = false }: {
  title: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
}) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[s.action, secondary && s.secondary, disabled && { opacity: 0.5 }]}>
      <Text style={[s.actionText, secondary && { color: C.gold }]}>{title}</Text>
    </Pressable>
  );
}

export function Empty({ text }: { text: string }) {
  return <Card><Txt style={{ textAlign: 'center' }}>{text}</Txt></Card>;
}

export function Busy() {
  return <View style={s.busy}><ActivityIndicator color={C.gold} size="large" /></View>;
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.green, paddingHorizontal: 18 },
  header: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 18 },
  heading: { color: C.ivory, fontSize: 21, fontWeight: 'bold' },
  back: { borderWidth: 1, borderColor: C.gold, borderRadius: 9, paddingHorizontal: 13, paddingVertical: 8 },
  backText: { color: C.gold, fontSize: 13 },
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 15, marginBottom: 12 },
  text: { color: C.ivory, fontSize: 14, textAlign: 'right', lineHeight: 23 },
  muted: { color: C.muted, fontSize: 12, textAlign: 'right', lineHeight: 21, marginTop: 5 },
  gold: { color: C.gold, fontWeight: 'bold', textAlign: 'right' },
  action: { backgroundColor: C.gold, paddingVertical: 13, paddingHorizontal: 15, borderRadius: 11, alignItems: 'center', marginTop: 10 },
  secondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.gold },
  actionText: { color: C.green, fontWeight: 'bold', fontSize: 14 },
  input: { backgroundColor: '#F3F0E7', color: '#173B34', borderRadius: 10, padding: 12, marginTop: 7, textAlign: 'right', fontSize: 14 },
  label: { color: C.gold, textAlign: 'right', marginTop: 12, fontSize: 13, fontWeight: '600' },
  busy: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
