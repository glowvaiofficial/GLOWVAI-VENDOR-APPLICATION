/**
 * Set my store location (parity with the website Profile): explains why GlowVai needs the position, asks for location
 * permission, reads the phone's position, then shows a Google map with a fixed centre pin: the vendor moves the map to
 * put the pin on the shop door, the app shows the address the server finds there (GET /api/shop/places/reverse), and
 * saves with PATCH /api/vendor/profile { coordinates }.
 * File: mobile/app/(vendor)/store-location.tsx
 */
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import ScreenShell from '../../src/components/ScreenShell';
import RealInteractiveMap from '../../src/components/RealInteractiveMap';
import StoreMap from '../../src/components/StoreMap';
import { Button, Card, EmptyState, SectionTitle, Toast, useToast } from '../../src/ui';
import { LOCKED_COPY, formatCoordinates, isLocked, mapsUrl, validCoordinates, type Coordinates } from '../../src/features/profile/storeSettings';
import { pinMismatch } from '../../src/features/profile/polishRules';
import { accountApi, loadVendorMe, useVendorMe } from '../../src/services/vendorApi/account';
import { friendlyError } from '../../src/services/vendorApi/http';
import { Colors, Layout, Spacing } from '../../src/theme/tokens';
import { TypeScale, FontFamily } from '../../src/theme/typography';

type LocationModule = typeof import('expo-location');

/** Loads expo-location on demand; null on a build that does not include it, so the screen still opens. */
function loadLocation(): LocationModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-location') as LocationModule;
  } catch {
    return null;
  }
}

type Phase = 'idle' | 'asking' | 'reading' | 'confirm' | 'saving';

export default function StoreLocationScreen() {
  const router = useRouter();
  const { me, refresh } = useVendorMe();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>('idle');
  const [found, setFound] = useState<Coordinates | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [needsSettings, setNeedsSettings] = useState(false);

  const app = me?.vendor.application ?? null;
  const saved = validCoordinates(app?.coordinates) ? app!.coordinates! : null;
  const locked = isLocked(app?.lockedFields, 'coordinates');

  const locate = async () => {
    setProblem(null);
    setNeedsSettings(false);
    const Location = loadLocation();
    if (!Location) {
      setProblem('Location is not available on this version of the app. Update the app and try again.');
      return;
    }
    try {
      setPhase('asking');
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setPhase('idle');
        setNeedsSettings(!perm.canAskAgain);
        setProblem('Location permission is off. Allow it for GlowVai Seller, then try again.');
        return;
      }
      setPhase('reading');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      if (!validCoordinates(coords)) {
        setPhase('idle');
        setProblem('That position does not look like a place in India. Move outdoors and try again.');
        return;
      }
      setFound(coords);
      setPhase('confirm');
    } catch {
      setPhase('idle');
      setProblem('We could not read your position. Turn on GPS and try again.');
    }
  };

  const save = async () => {
    if (!found) return;
    if (!validCoordinates(found)) {
      setProblem('That position does not look like a place in India. Move the map and try again.');
      return;
    }
    setPhase('saving');
    setProblem(null);
    try {
      await accountApi.updateProfile({ coordinates: found });
      await loadVendorMe(true).catch(() => {});
      await refresh();
      setFound(null);
      setPhase('idle');
      toast.show('Store location saved');
    } catch (err) {
      setPhase('confirm');
      setProblem(friendlyError(err));
    }
  };

  const busy = phase === 'asking' || phase === 'reading' || phase === 'saving';
  const confirming = phase === 'confirm' || phase === 'saving';

  return (
    <ScreenShell header={{ title: 'Store location', subtitle: 'Used to match nearby orders', showBack: true }} contentContainerStyle={s.content}>
      <View style={s.body}>
        <Card style={s.gap}>
          <SectionTitle title="Saved location" />
          {saved && pinMismatch(app?.city, saved) ? (
            <Text style={s.lockTitle} accessibilityRole="alert">
              Location needs updating. The saved pin does not match your store city. Use my current location below to re-pin.
            </Text>
          ) : saved ? (
            <>
              <StoreMap coordinates={saved} />
              <Text style={s.coords} accessibilityLabel={`Saved coordinates ${formatCoordinates(saved)}`}>
                {formatCoordinates(saved)}
              </Text>
              <Button label="Open in Maps" icon="map-outline" variant="secondary" compact onPress={() => void Linking.openURL(mapsUrl(saved))} />
              {!locked ? (
                <Button
                  label="Move the pin on the map"
                  icon="pin-outline"
                  variant="secondary"
                  compact
                  onPress={() => {
                    setProblem(null);
                    setFound(saved);
                    setPhase('confirm');
                  }}
                />
              ) : null}
            </>
          ) : null}
          {!saved ? (
            <EmptyState icon="location-outline" title="No location saved yet" message="Add your store's position so GlowVai can match orders to your shop." />
          ) : null}
        </Card>

        {locked ? (
          <Card style={s.gap}>
            <Text style={s.lockTitle}>{LOCKED_COPY}</Text>
            <Text style={s.text}>Your store location was set by GlowVai. To change it, send a request to support.</Text>
            <Button label="Contact support" variant="secondary" compact onPress={() => router.push('/(vendor)/support')} />
          </Card>
        ) : (
          <Card style={s.gap}>
            <SectionTitle title={confirming ? 'Confirm this position' : 'Use my current location'} />
            {confirming ? (
              <>
                {found ? (
                  <RealInteractiveMap
                    latitude={found.latitude}
                    longitude={found.longitude}
                    shopName={app?.storeName}
                    height={300}
                    onLocationSelect={loc => setFound({ latitude: loc.latitude, longitude: loc.longitude })}
                  />
                ) : null}
                <Text style={s.coords} accessibilityLabel={`New coordinates ${found ? formatCoordinates(found) : ''}`}>
                  {found ? formatCoordinates(found) : ''}
                </Text>
                <Text style={s.text}>Move the map so the pin sits at your shop door. Then save it.</Text>
                {found ? <Button label="Open in Maps" icon="map-outline" variant="secondary" compact onPress={() => void Linking.openURL(mapsUrl(found))} /> : null}
                <Button label="Save this location" onPress={save} loading={phase === 'saving'} />
                <Button label="Try again" variant="ghost" compact disabled={busy} onPress={locate} />
              </>
            ) : (
              <>
                <Text style={s.text}>
                  Stand at your shop, then tap the button. GlowVai asks your phone for its position once. It is used to match nearby orders and is never shown to customers.
                </Text>
                <Button label={busy ? 'Finding your position' : 'Use my current location'} icon="locate-outline" onPress={locate} loading={busy} />
              </>
            )}
            {problem ? (
              <Text style={s.problem} accessibilityRole="alert">
                {problem}
              </Text>
            ) : null}
            {needsSettings ? <Button label="Open phone settings" variant="secondary" compact onPress={() => void Linking.openSettings()} /> : null}
          </Card>
        )}
      </View>
      <Toast text={toast.text} />
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: Spacing.xl },
  body: { padding: Layout.gutter, gap: Layout.gap, width: '100%', maxWidth: 720, alignSelf: 'center' },
  gap: { gap: Layout.gap },
  coords: { fontFamily: FontFamily.mono, fontSize: 18, lineHeight: 26, color: Colors.textPrimary },
  text: { ...TypeScale.body, color: Colors.textSecondary },
  lockTitle: { ...TypeScale.title, color: Colors.textPrimary },
  problem: { ...TypeScale.body, color: Colors.dangerText },
});
