import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker, Circle, UrlTile } from 'react-native-maps';
import { LabInfoBottomSheet } from '../components/LabInfoBottomSheet';
import { useCurrentLocation } from '../hooks/useCurrentLocation';
import { useLabLocations } from '../hooks/useLabLocations';
import { calculateDistance } from '../services/locationService';
import { listenSessions } from '../services/sessionService';
import { LabLocation, SessionItem } from '../types/models';

export const MapScreen: React.FC = () => {
  const router = useRouter();
  const mapRef = useRef<MapView>(null);

  const { labs } = useLabLocations();
  const { location, refreshLocation } = useCurrentLocation(true);

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [selectedLab, setSelectedLab] = useState<LabLocation | null>(null);
  const [sheetVisible, setSheetVisible] = useState<boolean>(false);
  const [mapReady, setMapReady] = useState<boolean>(false);
  const [tracksViewChanges, setTracksViewChanges] = useState<boolean>(true);

  // Beri waktu setelah peta ready agar custom marker selesai dirender di Android, lalu matikan tracking demi efisiensi
  useEffect(() => {
    if (!mapReady) return;
    const timer = setTimeout(() => {
      setTracksViewChanges(false);
    }, 3000);
    return () => clearTimeout(timer);
  }, [mapReady, labs]);

  // 1. Listen ke semua sesi untuk mencocokkan sesi berjalan & berikutnya
  useEffect(() => {
    const unsub = listenSessions((allSessions) => {
      setSessions(allSessions);
    });
    return () => unsub();
  }, []);

  // Koordinat pusat peta default (Kampus / Lab B, C, D, AP)
  const centerCoords = useMemo(() => {
    if (labs.length > 0) {
      return {
        latitude: labs[0].latitude,
        longitude: labs[0].longitude,
      };
    }
    return {
      latitude: -7.048248,
      longitude: 110.440831,
    };
  }, [labs]);

  // Hitung sesi berjalan dan sesi berikutnya untuk lab terpilih
  const scheduleInfo = useMemo(() => {
    if (!selectedLab) return { currentSession: null, nextSession: null };

    const labNameLower = selectedLab.name.toLowerCase();
    const labIdLower = selectedLab.id.toLowerCase();

    const matchingSessions = sessions.filter((s) => {
      const room = (s.roomName || '').toLowerCase();
      return (
        room === labNameLower ||
        room.includes(labNameLower) ||
        labNameLower.includes(room) ||
        room.includes(labIdLower)
      );
    });

    const currentSession =
      matchingSessions.find((s) => s.status === 'BERJALAN') || null;
    const nextSession =
      matchingSessions.find((s) => s.status === 'BELUM_DIBUKA') || null;

    return { currentSession, nextSession };
  }, [selectedLab, sessions]);

  // Jarak pengguna ke lab terpilih
  const userDistanceToSelectedLab = useMemo(() => {
    if (!selectedLab || !location?.coords) return null;
    return Math.round(
      calculateDistance(
        location.coords.latitude,
        location.coords.longitude,
        selectedLab.latitude,
        selectedLab.longitude
      )
    );
  }, [selectedLab, location]);

  const handleCenterOnUser = () => {
    if (location?.coords && mapRef.current) {
      mapRef.current.animateToRegion(
        {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          latitudeDelta: 0.003,
          longitudeDelta: 0.003,
        },
        500
      );
    } else {
      refreshLocation();
    }
  };

  const handleNavigateToAttendance = (session: SessionItem) => {
    setSheetVisible(false);
    router.push({
      pathname: '/attendance',
      params: {
        sessionId: session.id,
        id: session.id,
        courseTitle: session.courseTitle,
        moduleName: session.moduleName,
        classGroup: session.classGroup,
        roomName: session.roomName,
        timeSlot: session.timeSlot,
        status: session.status,
      },
    });
  };

  const handleOpenGoogleMaps = (targetLab?: LabLocation | null) => {
    const lat = targetLab ? targetLab.latitude : centerCoords.latitude;
    const lng = targetLab ? targetLab.longitude : centerCoords.longitude;
    const label = encodeURIComponent(targetLab ? targetLab.name : 'Laboratorium Informatika');
    const url = Platform.select({
      ios: `maps:0,0?q=${label}@${lat},${lng}`,
      android: `geo:${lat},${lng}?q=${lat},${lng}(${label})`,
      default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    });
    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
    });
  };

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      {/* Google Maps / OpenStreetMap MapView */}
      <MapView
        ref={mapRef}
        style={styles.map}
        mapType={Platform.OS === 'android' ? 'none' : 'standard'}
        initialRegion={{
          latitude: centerCoords.latitude,
          longitude: centerCoords.longitude,
          latitudeDelta: 0.0035,
          longitudeDelta: 0.0035,
        }}
        showsUserLocation={true}
        showsMyLocationButton={false}
        showsCompass={false}
        onMapReady={() => setMapReady(true)}
      >
        {/* Layer Peta OpenStreetMap (CARTO Voyager Tile - Bebas API Key & Ramah Mobile) */}
        <UrlTile
          urlTemplate="https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png"
          maximumZ={19}
          flipY={false}
          zIndex={1}
          shouldReplaceMapContent={true}
        />

        {labs.map((lab) => (
          <React.Fragment key={lab.id}>
            <Circle
              center={{ latitude: lab.latitude, longitude: lab.longitude }}
              radius={lab.radiusMeters || 100}
              strokeColor="rgba(37, 99, 235, 0.85)"
              fillColor="rgba(37, 99, 235, 0.2)"
              strokeWidth={2}
              zIndex={5}
            />
            <Marker
              coordinate={{ latitude: lab.latitude, longitude: lab.longitude }}
              title={lab.name}
              description={lab.building}
              pinColor="#DC2626"
              tracksViewChanges={tracksViewChanges}
              zIndex={10}
              onPress={() => {
                setSelectedLab(lab);
                setSheetVisible(true);
              }}
            >
              <View style={styles.labPin}>
                <View style={styles.labBadge}>
                  <Text style={styles.labBadgeText}>{lab.name}</Text>
                </View>
                <View style={styles.labDot} />
              </View>
            </Marker>
          </React.Fragment>
        ))}
      </MapView>

      {!mapReady && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.loadingText}>Memuat peta laboratorium...</Text>
        </View>
      )}

      {/* Floating Header */}
      <SafeAreaView style={styles.floatingHeader} edges={['top']}>
        <View style={styles.headerRow}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => router.back()}
            activeOpacity={0.8}
          >
            <Text style={{ fontSize: 18, fontWeight: '700', color: '#111827' }}>←</Text>
          </TouchableOpacity>

          <View style={styles.headerTitleBox}>
            <Text style={styles.headerTitle}>Peta Laboratorium</Text>
            <Text style={styles.headerSubtitle}>
              {labs.length} Lab • OpenStreetMap (OSM)
            </Text>
          </View>

          <TouchableOpacity
            style={styles.headerButton}
            onPress={handleCenterOnUser}
            activeOpacity={0.8}
          >
            <Text style={{ fontSize: 18 }}>⌖</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {/* Tombol Buka di Aplikasi Google Maps External */}
      <View style={styles.externalMapContainer}>
        <TouchableOpacity
          style={styles.externalMapBtn}
          onPress={() => handleOpenGoogleMaps(selectedLab)}
          activeOpacity={0.85}
        >
          <Text style={styles.externalMapText}>
            {selectedLab ? `Buka ${selectedLab.name} di Google Maps ↗` : 'Buka di Aplikasi Google Maps ↗'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Legend Card Floating di Bawah */}
      <View style={styles.legendCard}>
        <View style={styles.legendItem}>
          <View style={styles.legendUserDot} />
          <Text style={styles.legendText}>Lokasi Anda</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={styles.legendLabDot} />
          <Text style={styles.legendText}>Lab Praktikum</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={styles.legendCircleBox} />
          <Text style={styles.legendText}>Radius 100 m</Text>
        </View>
      </View>

      {/* Bottom Sheet Informasi Lab Terpilih */}
      <LabInfoBottomSheet
        visible={sheetVisible}
        lab={selectedLab}
        currentSession={scheduleInfo.currentSession}
        nextSession={scheduleInfo.nextSession}
        userDistanceMeters={userDistanceToSelectedLab}
        onClose={() => setSheetVisible(false)}
        onNavigateToAttendance={handleNavigateToAttendance}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#E5E7EB',
  },
  map: {
    ...StyleSheet.absoluteFill,
  },
  labPin: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 80,
    height: 38,
  },
  labBadge: {
    backgroundColor: '#DC2626',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
  },
  labBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  labDot: {
    width: 8,
    height: 8,
    backgroundColor: '#DC2626',
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    marginTop: -2,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(243, 244, 246, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  floatingHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  headerButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  headerTitleBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  headerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111827',
  },
  headerSubtitle: {
    fontSize: 10,
    color: '#6B7280',
    fontWeight: '600',
    marginTop: 1,
  },
  externalMapContainer: {
    position: 'absolute',
    bottom: 80,
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 10,
  },
  externalMapBtn: {
    backgroundColor: '#1E293B',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 24,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  externalMapText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  legendCard: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    right: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendUserDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#2563EB',
  },
  legendLabDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#DC2626',
  },
  legendCircleBox: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#2563EB',
    backgroundColor: 'rgba(37, 99, 235, 0.2)',
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#374151',
  },
});

export default MapScreen;
