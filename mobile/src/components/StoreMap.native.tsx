/**
 * 16:9 rounded map card with ONE store pin (plus you, once located) (teal circle, white storefront icon, same pin family as the rider and
 * customer apps). If tiles do not load in 7 s it shows a calm note; "Open in Maps" on the screen still works.
 * File: mobile/src/components/StoreMap.native.tsx
 */
import { Ionicons } from '@expo/vector-icons';
import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LOCATE_DENIED_COPY, LOCATE_FAILED_COPY, locatePlan, mapTouch, showAllPlan, type MapPin } from '../features/profile/mapView';
import type { Coordinates } from '../features/profile/storeSettings';
import { storeMapRegion } from '../features/profile/storeSettings';
import { Colors, Shadows } from '../theme/tokens';
import type { StoreMapProps } from './StoreMap';

type LocationModule = typeof import('expo-location');

/** Loads expo-location on demand so a build without it still shows the map. */
function loadLocation(): LocationModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-location') as LocationModule;
  } catch {
    return null;
  }
}

const SLOW_MS = 7000;
const TRACK_MS = 900;

class Boundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <View style={[s.box, s.center]}>
        <Text style={s.t}>The map is not available. You can still tap Open in Maps.</Text>
      </View>
    ) : (
      this.props.children
    );
  }
}

function RoundButton({ icon, label, onPress, style }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; style?: object }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={({ pressed }) => [s.round, pressed && { opacity: 0.8 }, style]}>
      <Ionicons name={icon} size={20} color={Colors.primary} />
    </Pressable>
  );
}

type CanvasProps = StoreMapProps & { label: string; full: boolean; onToggleFull: () => void };

/** The live map: pan, pinch zoom, rotate; round buttons for full screen / back, locate me and show everyone. */
function MapCanvas({ coordinates, label, full, onToggleFull }: CanvasProps) {
  const insets = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [track, setTrack] = useState(true);
  const [me, setMe] = useState<Coordinates | null>(null);
  const [note, setNote] = useState('');
  const mapRef = useRef<MapView | null>(null);
  const touching = useRef(false);

  useEffect(() => {
    if (ready) return setSlow(false);
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [ready]);

  // The custom pin is redrawn only until it has rendered once (cheaper on Android).
  useEffect(() => {
    setTrack(true);
    const t = setTimeout(() => setTrack(false), TRACK_MS);
    return () => clearTimeout(t);
  }, [coordinates.latitude, coordinates.longitude]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 4000);
    return () => clearTimeout(t);
  }, [note]);

  const down = () => {
    if (!touching.current) {
      touching.current = true;
      mapTouch(1);
    }
  };
  const up = () => {
    if (touching.current) {
      touching.current = false;
      mapTouch(-1);
    }
  };
  useEffect(() => up, []);

  const pins: MapPin[] = useMemo(() => [{ kind: 'store', point: coordinates }, { kind: 'me', point: me }], [coordinates, me]);
  const go = (plan: ReturnType<typeof showAllPlan>) => {
    const m = mapRef.current;
    if (!m || plan.type === 'none') return;
    if (plan.type === 'center') m.animateToRegion({ latitude: plan.point.latitude, longitude: plan.point.longitude, latitudeDelta: plan.delta, longitudeDelta: plan.delta }, 300);
    else m.fitToCoordinates(plan.points, { edgePadding: { top: 72, right: 64, bottom: 72, left: 64 }, animated: true });
  };

  const locateMe = async () => {
    setNote('');
    const Location = loadLocation();
    if (!Location) {
      setNote(LOCATE_FAILED_COPY);
      return;
    }
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setNote(LOCATE_DENIED_COPY);
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const fix = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      const plan = locatePlan(fix);
      if (plan.type !== 'center') {
        setNote(LOCATE_FAILED_COPY);
        return;
      }
      setMe(fix);
      go(plan);
    } catch {
      setNote(LOCATE_FAILED_COPY);
    }
  };

  // "Show everyone": the store and, once known, you. With no fix yet it asks once, then fits both.
  const showEveryone = async () => {
    const Location = loadLocation();
    if (!me && Location) {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.granted) {
          const last = (await Location.getLastKnownPositionAsync({ maxAge: 120_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
          const fix = { latitude: last.coords.latitude, longitude: last.coords.longitude };
          setMe(fix);
          go(showAllPlan([{ kind: 'store', point: coordinates }, { kind: 'me', point: fix }]));
          return;
        }
      } catch {
        // fall through to the store alone
      }
    }
    go(showAllPlan(pins));
  };

  const top = full ? Math.max(insets.top, 12) + 8 : 10;
  const bottom = full ? Math.max(insets.bottom, 12) + 8 : 10;
  return (
    <View style={full ? s.full : s.box} accessibilityLabel="Map showing your store position" onTouchStart={down} onTouchEnd={up} onTouchCancel={up}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_GOOGLE}
        initialRegion={storeMapRegion(coordinates)}
        showsUserLocation={!!me}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        scrollEnabled
        zoomEnabled
        zoomControlEnabled={Platform.OS === 'android' && full}
        rotateEnabled
        pitchEnabled={false}
        onMapReady={() => setReady(true)}
        onMapLoaded={() => setReady(true)}
      >
        <Marker coordinate={coordinates} title={label} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={track}>
          <View style={s.pin}>
            <Ionicons name="storefront" size={18} color={Colors.background} />
          </View>
        </Marker>
      </MapView>
      {!ready ? (
        <View style={[StyleSheet.absoluteFill, s.center, { backgroundColor: Colors.primaryLight }]} pointerEvents="none">
          <Ionicons name="map-outline" size={28} color={Colors.primary} />
          <Text style={s.t}>{slow ? 'Map is slow to load, you can still tap Open in Maps' : 'Loading the map'}</Text>
        </View>
      ) : null}
      {full ? <RoundButton icon="arrow-back" label="Close map" onPress={onToggleFull} style={{ position: 'absolute', top, left: 12 }} /> : null}
      <View style={[s.buttons, { bottom }]} pointerEvents="box-none">
        <RoundButton icon="people" label="Show everyone on the map" onPress={() => void showEveryone()} />
        <RoundButton icon="locate" label="Centre the map on my location" onPress={() => void locateMe()} />
        {!full ? <RoundButton icon="expand" label="Full screen map" onPress={onToggleFull} /> : null}
      </View>
      {note ? (
        <View style={s.note} pointerEvents="none" accessibilityLiveRegion="polite">
          <Text style={s.noteText}>{note}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function StoreMap({ coordinates, label = 'Your store' }: StoreMapProps) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setFull(false);
      return true;
    });
    return () => sub.remove();
  }, [full]);
  return (
    <Boundary>
      <MapCanvas coordinates={coordinates} label={label} full={false} onToggleFull={() => setFull(true)} />
      <Modal visible={full} animationType="slide" onRequestClose={() => setFull(false)} statusBarTranslucent>
        <SafeAreaProvider>
          <MapCanvas coordinates={coordinates} label={label} full onToggleFull={() => setFull(false)} />
        </SafeAreaProvider>
      </Modal>
    </Boundary>
  );
}

const s = StyleSheet.create({
  pin: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: Colors.background, backgroundColor: Colors.storePin },
  full: { flex: 1, backgroundColor: Colors.primaryLight },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center', ...Shadows.raised },
  buttons: { position: 'absolute', right: 10, gap: 8, alignItems: 'center' },
  note: { position: 'absolute', left: 16, right: 72, top: 10, backgroundColor: Colors.background, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: Colors.border },
  noteText: { fontSize: 13, color: Colors.infoText, lineHeight: 18 },
  box: { width: '100%', aspectRatio: 16 / 9, borderRadius: 16, overflow: 'hidden', backgroundColor: Colors.primaryLight, borderWidth: 1, borderColor: Colors.border },
  center: { alignItems: 'center', justifyContent: 'center', padding: 16, gap: 4 },
  t: { fontSize: 13, color: Colors.infoText, textAlign: 'center', lineHeight: 18 },
});
