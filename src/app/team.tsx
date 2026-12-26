
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Pressable,
    RefreshControl,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

type Worker = {
  id: string;
  full_name: string;
  phone: string;
};

type Hotel = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
};

export default function TeamScreen() {
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [hotelError, setHotelError] = useState('');

  const loadWorkers = useCallback(async () => {
    setError('');
    setHotelError('');

    // تحميل الفنادق التي لديها إحداثيات محفوظة
    const { data: hotelData, error: hotelFetchError } = await supabase
      .from('hotels')
      .select('id, name, latitude, longitude')
      .eq('status', 'active')
      .not('latitude', 'is', null)
      .not('longitude', 'is', null);

    if (hotelFetchError) {
      setHotelError('تعذر تحميل مواقع الفنادق.');
      setHotels([]);
    } else {
      const validHotels = (hotelData ?? [])
        .filter(
          (hotel) =>
            hotel.latitude !== null &&
            hotel.longitude !== null
        )
        .map((hotel) => ({
          id: hotel.id,
          name: hotel.name,
          latitude: Number(hotel.latitude),
          longitude: Number(hotel.longitude),
        }));

      setHotels(validHotels);
    }

    // تحميل العاملين المعتمدين
    const { data, error: fetchError } = await supabase
      .from('profiles')
      .select('id, full_name, phone')
      .eq('app_role', 'field_worker')
      .eq('approval_status', 'approved')
      .order('full_name');

    if (fetchError) {
      setError('تعذر تحميل قائمة الفريق. حاولي مرة أخرى.');
    } else {
      setWorkers(data ?? []);
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void loadWorkers();
  }, [loadWorkers]);

  const handleRefresh = () => {
    setRefreshing(true);
    void loadWorkers();
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>رجوع</Text>
        </Pressable>

        <View style={styles.headerTitle}>
          <Text style={styles.brand}>مَيدان</Text>
          <Text style={styles.pageTitle}>الفريق الميداني</Text>
        </View>
      </View>
      <Pressable
        style={styles.assignButton}
        onPress={() => router.push('/assign-task')}
      >
        <Text style={styles.assignButtonText}>＋ تكليف بمهمة</Text>
      </Pressable>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#D5B979"
          />
        }
      >
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>إجمالي العاملين المعتمدين</Text>
          <Text style={styles.summaryNumber}>{workers.length}</Text>
          <Text style={styles.summaryHint}>
            جميع العاملين ضمن فريق ميداني واحد
          </Text>
        </View>

        <Text style={styles.sectionTitle}>خريطة الفريق والفنادق</Text>

        <View style={styles.mapContainer}>
          <MapView
            style={styles.map}
            initialRegion={{
              latitude: 21.4225,
              longitude: 39.8262,
              latitudeDelta: 0.08,
              longitudeDelta: 0.08,
            }}
            showsUserLocation={false}
            showsCompass
            showsScale
            toolbarEnabled={false}
          >
            {hotels.map((hotel) => (
              <Marker
                key={hotel.id}
                coordinate={{
                  latitude: hotel.latitude,
                  longitude: hotel.longitude,
                }}
                title={hotel.name}
                description="فندق مسجل في ميدان"
                pinColor="#D5B979"
              />
            ))}
          </MapView>

          <View style={styles.mapLabel}>
            <Text style={styles.mapLabelText}>مكة المكرمة</Text>
          </View>
        </View>

        <View style={styles.mapInfo}>
          <Text style={styles.mapNote}>
            {hotelError
              ? hotelError
              : hotels.length > 0
                ? `تظهر على الخريطة ${hotels.length} فنادق مسجلة ولديها مواقع محفوظة.`
                : 'لا توجد فنادق نشطة بإحداثيات محفوظة حتى الآن.'}
          </Text>

          <View style={styles.legend}>
            <View style={styles.legendDot} />
            <Text style={styles.legendText}>مواقع الفنادق</Text>
          </View>
        </View>

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>قائمة العاملين</Text>
          <Text style={styles.countText}>{workers.length} عامل</Text>
        </View>

        {loading ? (
          <ActivityIndicator
            size="large"
            color="#D5B979"
            style={styles.loader}
          />
        ) : error ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{error}</Text>
            <Pressable onPress={loadWorkers} style={styles.retryButton}>
              <Text style={styles.retryText}>إعادة المحاولة</Text>
            </Pressable>
          </View>
        ) : workers.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              لا يوجد عاملون ميدانيون معتمدون حتى الآن.
            </Text>
          </View>
        ) : (
          workers.map((worker) => (
            <View key={worker.id} style={styles.workerCard}>
              <View style={styles.workerInfo}>
                <Text style={styles.workerName}>
                  {worker.full_name || 'بدون اسم'}
                </Text>
                <Text style={styles.workerPhone}>
                  {worker.phone || 'لا يوجد رقم هاتف'}
                </Text>
                <Text style={styles.locationStatus}>
                  الموقع: بانتظار التفعيل
                </Text>
              </View>

              <View style={styles.avatar}>
                <Text style={styles.avatarText}>♙</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#103D35',
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 18,
  },
  headerTitle: {
    alignItems: 'flex-end',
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
  brand: {
    color: '#D5B979',
    fontSize: 13,
  },
  pageTitle: {
    color: '#F3F0E7',
    fontSize: 23,
    fontWeight: 'bold',
    marginTop: 4,
  },
  content: {
    paddingBottom: 35,
  },
  summaryCard: {
    backgroundColor: '#194A40',
    borderRadius: 16,
    padding: 20,
    alignItems: 'flex-end',
    marginTop: 12,
    marginBottom: 25,
  },
  summaryLabel: {
    color: '#C5D1CB',
    fontSize: 13,
  },
  summaryNumber: {
    color: '#D5B979',
    fontSize: 38,
    fontWeight: 'bold',
    marginTop: 5,
  },
  summaryHint: {
    color: '#C5D1CB',
    fontSize: 11,
    marginTop: 5,
  },
  sectionTitle: {
    color: '#F3F0E7',
    fontSize: 17,
    fontWeight: 'bold',
    textAlign: 'right',
  },
  mapContainer: {
    height: 270,
    borderRadius: 16,
    overflow: 'hidden',
    marginTop: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#42665B',
  },
  map: {
    flex: 1,
  },
  mapLabel: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#103D35',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D5B979',
  },
  mapLabelText: {
    color: '#F3F0E7',
    fontSize: 12,
    fontWeight: '600',
  },
  mapInfo: {
    marginBottom: 25,
  },
  mapNote: {
    color: '#C5D1CB',
    fontSize: 11,
    textAlign: 'right',
    lineHeight: 19,
  },
  legend: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    marginTop: 8,
    gap: 7,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#D5B979',
  },
  legendText: {
    color: '#D5B979',
    fontSize: 11,
  },
  listHeader: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  countText: {
    color: '#D5B979',
    fontSize: 12,
  },
  workerCard: {
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 14,
    padding: 15,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  workerInfo: {
    flex: 1,
    alignItems: 'flex-end',
  },
  workerName: {
    color: '#F3F0E7',
    fontSize: 15,
    fontWeight: 'bold',
  },
  workerPhone: {
    color: '#C5D1CB',
    fontSize: 12,
    marginTop: 5,
  },
  locationStatus: {
    color: '#D5B979',
    fontSize: 11,
    marginTop: 7,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#D5B979',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  avatarText: {
    color: '#103D35',
    fontSize: 23,
  },
  emptyCard: {
    backgroundColor: '#194A40',
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    color: '#C5D1CB',
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 22,
  },
  retryButton: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 9,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  retryText: {
    color: '#D5B979',
    fontSize: 12,
      },
      assignButton: {
    backgroundColor: '#D5B979',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 12,
  },
  assignButtonText: {
    color: '#103D35',
    fontSize: 15,
    fontWeight: 'bold',
  },

  loader: {
    marginTop: 30,
  },
});
