
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Pressable,
    StatusBar,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import MapView, { Callout, Marker, Region } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

type Hotel = {
  id: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  maps_url: string | null;
};

type WorkerLocation = {
  latitude: number;
  longitude: number;
};

const MAKKAH_REGION: Region = {
  latitude: 21.3891,
  longitude: 39.8579,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

export default function FieldWorkerMapScreen() {
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [workerLocation, setWorkerLocation] =
    useState<WorkerLocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [locationMessage, setLocationMessage] = useState(
    'جارٍ تحديد موقعك...'
  );
  const [refreshing, setRefreshing] = useState(false);

  const loadHotels = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('hotels')
        .select('id, name, address, latitude, longitude, maps_url')
        .eq('status', 'active')
        .order('name', { ascending: true });

      if (error) throw error;

      setHotels((data || []) as Hotel[]);
    } catch {
      Alert.alert(
        'تعذر تحميل الفنادق',
        'تحققي من اتصال الإنترنت وحاولي مرة أخرى.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadWorkerLocation = useCallback(async () => {
    try {
      const permission =
        await Location.requestForegroundPermissionsAsync();

      if (permission.status !== 'granted') {
        setLocationMessage('إذن الموقع غير مفعّل');
        return;
      }

      const enabled = await Location.hasServicesEnabledAsync();

      if (!enabled) {
        setLocationMessage('خدمة الموقع متوقفة في الجهاز');
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      setWorkerLocation({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });

      setLocationMessage(
        position.coords.accuracy === null
          ? 'تم تحديد موقعك'
          : `دقة الموقع حوالي ${Math.round(position.coords.accuracy)} متر`
      );
    } catch {
      setLocationMessage('تعذر تحديد الموقع حاليًا');
    }
  }, []);

  useEffect(() => {
    void loadHotels();
    void loadWorkerLocation();
  }, [loadHotels, loadWorkerLocation]);

  const refreshMap = async () => {
    setRefreshing(true);
    await Promise.all([loadHotels(), loadWorkerLocation()]);
  };

  const validHotels = hotels.filter(
    (hotel) =>
      hotel.latitude !== null &&
      hotel.longitude !== null &&
      Number.isFinite(Number(hotel.latitude)) &&
      Number.isFinite(Number(hotel.longitude))
  );

  const firstCoordinate = validHotels[0];

  const initialRegion: Region = workerLocation
    ? {
        ...workerLocation,
        latitudeDelta: 0.04,
        longitudeDelta: 0.04,
      }
    : firstCoordinate
      ? {
          latitude: Number(firstCoordinate.latitude),
          longitude: Number(firstCoordinate.longitude),
          latitudeDelta: 0.04,
          longitudeDelta: 0.04,
        }
      : MAKKAH_REGION;

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle="light-content" />
        <ActivityIndicator size="large" color="#D5B979" />
        <Text style={styles.loadingText}>جارٍ تحميل الخريطة...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <Text style={styles.backText}>رجوع</Text>
        </Pressable>

        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle}>الخريطة الميدانية</Text>
          <Text style={styles.headerSubtitle}>مَيدان • مكة المكرمة</Text>
        </View>
      </View>

      <View style={styles.locationCard}>
        <View style={styles.locationDot} />
        <View style={styles.locationTextContainer}>
          <Text style={styles.locationTitle}>موقع العامل</Text>
          <Text style={styles.locationDescription}>
            {locationMessage}
          </Text>
        </View>

        <Pressable
          style={styles.refreshButton}
          onPress={refreshMap}
          disabled={refreshing}
        >
          <Text style={styles.refreshText}>
            {refreshing ? '...' : 'تحديث'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.mapContainer}>
        <MapView
          style={styles.map}
          initialRegion={initialRegion}
          showsCompass
          showsScale
          toolbarEnabled={false}
        >
          {workerLocation ? (
            <Marker
              coordinate={workerLocation}
              title="موقعي الحالي"
              description="موقع العامل الميداني"
              pinColor="#2479D8"
            />
          ) : null}

          {validHotels.map((hotel) => (
            <Marker
              key={hotel.id}
              coordinate={{
                latitude: Number(hotel.latitude),
                longitude: Number(hotel.longitude),
              }}
              title={hotel.name}
              description={hotel.address || 'فندق مسجل في ميدان'}
              pinColor="#D5B979"
            >
              <Callout>
                <View style={styles.callout}>
                  <Text style={styles.calloutTitle}>
                    {hotel.name}
                  </Text>
                  <Text style={styles.calloutDescription}>
                    {hotel.address || 'لا يوجد عنوان مسجل'}
                  </Text>
                  <Text style={styles.calloutHint}>
                    فندق نشط في ميدان
                  </Text>
                </View>
              </Callout>
            </Marker>
          ))}
        </MapView>
      </View>

      <View style={styles.legendCard}>
        <View style={styles.legendRow}>
          <View style={styles.workerLegendDot} />
          <Text style={styles.legendText}>موقع العامل</Text>
        </View>

        <View style={styles.legendRow}>
          <View style={styles.hotelLegendDot} />
          <Text style={styles.legendText}>الفنادق النشطة</Text>
        </View>

        <View style={styles.hotelCount}>
          <Text style={styles.hotelCountNumber}>
            {validHotels.length}
          </Text>
          <Text style={styles.hotelCountLabel}>
            فندق بإحداثيات
          </Text>
        </View>
      </View>

      {hotels.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>لا توجد فنادق مسجلة</Text>
          <Text style={styles.emptyText}>
            ستظهر الفنادق هنا عند إضافتها وتفعيلها من الإدارة أو التشغيل.
          </Text>
        </View>
      ) : validHotels.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>لا توجد إحداثيات للفنادق</Text>
          <Text style={styles.emptyText}>
            الفنادق موجودة، لكن لا تتوفر لها إحداثيات على الخريطة حتى الآن.
          </Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#103D35',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#103D35',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#F3F0E7',
    marginTop: 14,
    fontSize: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  backButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  backText: {
    color: '#D5B979',
    fontSize: 13,
  },
  headerTitleContainer: {
    alignItems: 'flex-end',
  },
  headerTitle: {
    color: '#F3F0E7',
    fontSize: 20,
    fontWeight: 'bold',
  },
  headerSubtitle: {
    color: '#A9BCB3',
    fontSize: 11,
    marginTop: 4,
  },
  locationCard: {
    marginHorizontal: 15,
    marginBottom: 12,
    padding: 13,
    borderRadius: 13,
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#42665B',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 9,
  },
  locationDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#69C58B',
  },
  locationTextContainer: {
    flex: 1,
    alignItems: 'flex-end',
  },
  locationTitle: {
    color: '#F3F0E7',
    fontSize: 13,
    fontWeight: 'bold',
  },
  locationDescription: {
    color: '#C5D1CB',
    fontSize: 11,
    marginTop: 4,
    textAlign: 'right',
  },
  refreshButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  refreshText: {
    color: '#D5B979',
    fontSize: 12,
    fontWeight: 'bold',
  },
  mapContainer: {
    flex: 1,
    marginHorizontal: 12,
    borderRadius: 17,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#42665B',
  },
  map: {
    flex: 1,
  },
  callout: {
    minWidth: 150,
    maxWidth: 220,
    padding: 7,
    alignItems: 'flex-end',
  },
  calloutTitle: {
    color: '#103D35',
    fontSize: 14,
    fontWeight: 'bold',
    textAlign: 'right',
  },
  calloutDescription: {
    color: '#52645D',
    fontSize: 11,
    marginTop: 5,
    textAlign: 'right',
  },
  calloutHint: {
    color: '#92733A',
    fontSize: 10,
    marginTop: 5,
  },
  legendCard: {
    marginHorizontal: 15,
    marginTop: 12,
    marginBottom: 12,
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 13,
    padding: 13,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  legendRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 7,
  },
  workerLegendDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#2479D8',
  },
  hotelLegendDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#D5B979',
  },
  legendText: {
    color: '#F3F0E7',
    fontSize: 11,
  },
  hotelCount: {
    alignItems: 'center',
  },
  hotelCountNumber: {
    color: '#D5B979',
    fontSize: 19,
    fontWeight: 'bold',
  },
  hotelCountLabel: {
    color: '#C5D1CB',
    fontSize: 9,
    marginTop: 2,
  },
  emptyCard: {
    marginHorizontal: 15,
    marginBottom: 15,
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#194A40',
    alignItems: 'flex-end',
  },
  emptyTitle: {
    color: '#F3F0E7',
    fontSize: 13,
    fontWeight: 'bold',
  },
  emptyText: {
    color: '#C5D1CB',
    fontSize: 11,
    lineHeight: 19,
    textAlign: 'right',
    marginTop: 5,
  },
});