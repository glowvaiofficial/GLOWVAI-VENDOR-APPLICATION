import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import type { ApproachLine } from '../features/orders/approachLine';
import { Colors } from '../theme/tokens';

/** A small map: the road from the delivery partner (position rounded to about 110 m) to this store. */
export function ApproachMap({ line }: { line: ApproachLine }) {
  const ref = useRef<MapView>(null);
  useEffect(() => {
    ref.current?.fitToCoordinates([line.rider, line.store], { edgePadding: { top: 40, right: 40, bottom: 40, left: 40 }, animated: false });
  }, [line]);
  return (
    <View style={s.box}>
      <MapView
        ref={ref}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_GOOGLE}
        toolbarEnabled={false}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        initialRegion={{ latitude: line.store.latitude, longitude: line.store.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 }}
      >
        <Polyline coordinates={line.points} strokeColor={Colors.primary} strokeWidth={4} />
        <Marker coordinate={line.store} title="Your store" pinColor="teal" />
        <Marker coordinate={line.rider} title="Delivery partner" pinColor="blue" />
      </MapView>
    </View>
  );
}

const s = StyleSheet.create({ box: { height: 150, borderRadius: 14, overflow: 'hidden', marginTop: 10, backgroundColor: Colors.surface } });
