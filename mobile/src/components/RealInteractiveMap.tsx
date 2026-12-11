/**
 * Store pin picker, shared types and the non-native fallback (web export). The real map is Google Maps through
 * react-native-maps in RealInteractiveMap.native.tsx; the web export has no map, so it asks for the address in the
 * fields instead.
 * File: mobile/src/components/RealInteractiveMap.tsx
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MAP_BLOCKED_COPY, type Place } from '../features/profile/placeLookup';
import { Colors } from '../theme/tokens';

export interface MapPickerProps {
  latitude: number;
  longitude: number;
  shopName?: string;
  /** Map height in px (default 320). */
  height?: number;
  /** Called when the pin settles (coordinates only), then again with the address once the server answers. */
  onLocationSelect: (location: {
    latitude: number;
    longitude: number;
    address?: string;
    locality?: string;
    city?: string;
    pinCode?: string;
    place?: Place;
  }) => void;
}

export default function RealInteractiveMap({ height = 120 }: MapPickerProps) {
  return (
    <View style={[s.box, { minHeight: Math.min(height, 120) }]}>
      <Text style={s.text}>{MAP_BLOCKED_COPY}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  box: { width: '100%', borderRadius: 16, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.primaryLight, padding: 16, justifyContent: 'center' },
  text: { fontSize: 13, lineHeight: 18, color: Colors.infoText },
});
