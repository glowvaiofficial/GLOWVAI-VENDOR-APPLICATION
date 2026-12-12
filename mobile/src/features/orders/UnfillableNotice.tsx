/**
 * Tells the store about waiting orders it cannot fill from its own stock: which items are missing and how many are needed,
 * with a button to the inventory. Never shows who the customer is. Shows nothing when there is nothing to say.
 * File: mobile/src/features/orders/UnfillableNotice.tsx
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import useVendorStore from '../../store/useVendorStore';
import { Colors, Spacing } from '../../theme/tokens';
import { FontFamily } from '../../theme/typography';
import { missingLine, unfillableHeading } from './unfillableRules';

export default function UnfillableNotice() {
  const router = useRouter();
  const list = useVendorStore(st => st.unfillable);
  const heading = unfillableHeading(list.length);
  if (!heading) return null;
  const lines = [...new Set(list.flatMap(o => o.missing.map(missingLine)))].slice(0, 6);
  return (
    <View style={s.card} accessibilityRole="summary" accessibilityLabel={heading}>
      <View style={s.row}>
        <Ionicons name="alert-circle-outline" size={22} color={Colors.warning} />
        <Text style={s.title}>{heading}</Text>
      </View>
      <Text style={s.body}>You are not offered these orders because the items are not in your store. Add them to your inventory to receive them.</Text>
      {lines.map(l => (
        <Text key={l} style={s.line}>{`\u2022 ${l}`}</Text>
      ))}
      <Pressable onPress={() => router.push('/(vendor)/catalog' as never)} accessibilityRole="button" style={s.btn}>
        <Text style={s.btnText}>Open inventory</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: Colors.warningLight, borderColor: Colors.warningBorder, borderWidth: 1, borderRadius: 14, padding: Spacing.md, gap: 6, marginTop: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 21, color: Colors.warning, flex: 1 },
  body: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, color: Colors.warning },
  line: { fontFamily: FontFamily.medium, fontSize: 13, lineHeight: 18, color: Colors.warning },
  btn: { alignSelf: 'flex-start', backgroundColor: Colors.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, marginTop: 4 },
  btnText: { fontFamily: FontFamily.semibold, fontSize: 14, color: Colors.card },
});
