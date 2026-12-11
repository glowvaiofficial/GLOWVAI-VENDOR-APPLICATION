/**
 * Store pin picker (Google Maps). The vendor moves the map under a fixed centre pin, or taps "Use my location";
 * once the map settles the app asks the GlowVai server for the address at that point (GET /api/shop/places/reverse)
 * and shows it under the map. If the map or the lookup fails the screen's own address fields still work.
 * File: mobile/src/components/RealInteractiveMap.native.tsx
 */
import { Ionicons } from '@expo/vector-icons';
import React, { Component, useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { PROVIDER_GOOGLE, type Region } from 'react-native-maps';
import { LOCATE_DENIED_COPY, LOCATE_FAILED_COPY, mapTouch } from '../features/profile/mapView';
import { MAP_BLOCKED_COPY, PLACE_ERROR_COPY, PLACE_NONE_COPY, PLACE_RESOLVING_COPY, movedEnough, placeLabel, type Place } from '../features/profile/placeLookup';
import { storeMapRegion, validCoordinates } from '../features/profile/storeSettings';
import { reverseLookup } from '../services/vendorApi/places';
import { Colors, Shadows } from '../theme/tokens';
import type { MapPickerProps } from './RealInteractiveMap';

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

const SLOW_MS = 8000;
const SETTLE_MS = 450;

type Status = 'idle' | 'resolving' | 'found' | 'none' | 'error';

class Boundary extends Component<{ height: number; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <View style={[s.box, s.center, { height: this.props.height }]}>
        <Text style={s.note}>{MAP_BLOCKED_COPY}</Text>
      </View>
    ) : (
      this.props.children
    );
  }
}

function Picker({ latitude, longitude, height = 320, onLocationSelect }: MapPickerProps) {
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [place, setPlace] = useState<Place | null>(null);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);
  const [locateNote, setLocateNote] = useState('');
  const [needsSettings, setNeedsSettings] = useState(false);
  const mapRef = useRef<MapView | null>(null);
  const last = useRef({ latitude, longitude });
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touching = useRef(false);
  const onSelect = useRef(onLocationSelect);
  onSelect.current = onLocationSelect;
  const initial = useRef(storeMapRegion({ latitude, longitude }));

  useEffect(() => {
    if (ready) return setSlow(false);
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [ready]);

  const up = () => {
    if (touching.current) {
      touching.current = false;
      mapTouch(-1);
    }
  };
  const down = () => {
    if (!touching.current) {
      touching.current = true;
      mapTouch(1);
    }
  };
  useEffect(
    () => () => {
      up();
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // The parent moved the pin (for example after its own GPS read): follow it.
  useEffect(() => {
    const next = { latitude, longitude };
    if (!validCoordinates(next) || !movedEnough(last.current, next)) return;
    mapRef.current?.animateToRegion({ ...next, latitudeDelta: 0.004, longitudeDelta: 0.004 }, 300);
  }, [latitude, longitude]);

  const lookup = useCallback(async (point: { latitude: number; longitude: number }) => {
    const mine = ++seq.current;
    setStatus('resolving');
    setError('');
    try {
      const found = await reverseLookup(point);
      if (mine !== seq.current) return;
      setPlace(found);
      setStatus(found ? 'found' : 'none');
      if (found) {
        onSelect.current({ ...point, address: found.line1, locality: found.area || found.landmark, city: found.city, pinCode: found.pincode, place: found });
      }
    } catch {
      if (mine !== seq.current) return;
      setPlace(null);
      setStatus('error');
      setError(PLACE_ERROR_COPY);
    }
  }, []);

  const settled = (r: Region) => {
    const point = { latitude: r.latitude, longitude: r.longitude };
    if (!validCoordinates(point) || !movedEnough(last.current, point)) return;
    last.current = point;
    seq.current += 1;
    setPlace(null);
    setStatus('resolving');
    onSelect.current(point);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void lookup(point), SETTLE_MS);
  };

  const locate = async () => {
    setLocateNote('');
    setNeedsSettings(false);
    const Location = loadLocation();
    if (!Location) return setLocateNote(LOCATE_FAILED_COPY);
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setNeedsSettings(!perm.canAskAgain);
        return setLocateNote(`${LOCATE_DENIED_COPY} You can also move the map to your shop instead.`);
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const fix = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      if (!validCoordinates(fix)) return setLocateNote(LOCATE_FAILED_COPY);
      mapRef.current?.animateToRegion({ ...fix, latitudeDelta: 0.004, longitudeDelta: 0.004 }, 350);
    } catch {
      setLocateNote(LOCATE_FAILED_COPY);
    } finally {
      setLocating(false);
    }
  };

  return (
    <View>
      <View style={[s.box, { height }]} accessibilityLabel="Map. Move the map so the pin sits on your shop entrance." onTouchStart={down} onTouchEnd={up} onTouchCancel={up}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={PROVIDER_GOOGLE}
          initialRegion={initial.current}
          showsMyLocationButton={false}
          toolbarEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
          zoomControlEnabled={Platform.OS === 'android'}
          onMapReady={() => setReady(true)}
          onMapLoaded={() => setReady(true)}
          onRegionChangeComplete={settled}
        />
        <View style={s.pinWrap} pointerEvents="none">
          <Ionicons name="location-sharp" size={46} color={Colors.storePin} />
        </View>
        {!ready ? (
          <View style={[StyleSheet.absoluteFill, s.center, { backgroundColor: Colors.primaryLight }]} pointerEvents="none">
            <Ionicons name="map-outline" size={28} color={Colors.primary} />
            <Text style={s.note}>{slow ? MAP_BLOCKED_COPY : 'Loading the map'}</Text>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Use my location"
          accessibilityState={{ busy: locating }}
          disabled={locating}
          onPress={() => void locate()}
          hitSlop={4}
          style={({ pressed }) => [s.round, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name={locating ? 'hourglass-outline' : 'locate'} size={20} color={Colors.primary} />
        </Pressable>
      </View>
      <View style={s.status} accessibilityLiveRegion="polite">
        {status === 'resolving' ? <Text style={s.note}>{PLACE_RESOLVING_COPY}</Text> : null}
        {status === 'found' && place ? <Text style={s.address}>{placeLabel(place)}</Text> : null}
        {status === 'none' ? <Text style={s.note}>{PLACE_NONE_COPY}</Text> : null}
        {status === 'error' ? <Text style={s.problem}>{error}</Text> : null}
        {status === 'idle' ? <Text style={s.note}>Move the map so the pin sits on your shop entrance.</Text> : null}
        {locateNote ? (
          <Text style={s.problem} accessibilityRole="alert">
            {locateNote}
          </Text>
        ) : null}
        {needsSettings ? (
          <Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()} style={s.link}>
            <Text style={s.linkText}>Open phone settings</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export default function RealInteractiveMap(props: MapPickerProps) {
  return (
    <Boundary height={props.height ?? 320}>
      <Picker {...props} />
    </Boundary>
  );
}

const s = StyleSheet.create({
  box: { width: '100%', borderRadius: 16, overflow: 'hidden', backgroundColor: Colors.primaryLight, borderWidth: 1, borderColor: Colors.border },
  center: { alignItems: 'center', justifyContent: 'center', padding: 16, gap: 4 },
  // The icon's tip sits on the exact centre of the map.
  pinWrap: { position: 'absolute', top: '50%', left: '50%', marginLeft: -23, marginTop: -44, width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  round: { position: 'absolute', right: 10, bottom: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center', ...Shadows.raised },
  status: { paddingTop: 8, gap: 4 },
  address: { fontSize: 14, lineHeight: 20, color: Colors.textPrimary },
  note: { fontSize: 13, lineHeight: 18, color: Colors.infoText, textAlign: 'left' },
  problem: { fontSize: 13, lineHeight: 18, color: Colors.dangerText },
  link: { alignSelf: 'flex-start', paddingVertical: 6 },
  linkText: { fontSize: 13, color: Colors.primary, textDecorationLine: 'underline' },
});
