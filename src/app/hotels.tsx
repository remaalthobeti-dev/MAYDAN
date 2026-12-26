
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import MapView, { Marker, Region } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

type Coordinates = {
  latitude: number;
  longitude: number;
};

type Hotel = {
  id: string;
  name: string;
  maps_url: string | null;
  city: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
};

const MECCA_REGION: Region = {
  latitude: 21.4225,
  longitude: 39.8262,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

function extractCoordinates(url: string): Coordinates | null {
  let decoded = url;

  try {
    decoded = decodeURIComponent(url);
  } catch {
    // Keep the original URL if decoding fails.
  }

  const patterns = [
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i,
  ];

  for (const pattern of patterns) {
    const match = decoded.match(pattern);

    if (match) {
      const latitude = Number(match[1]);
      const longitude = Number(match[2]);

      if (
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180
      ) {
        return { latitude, longitude };
      }
    }
  }

  return null;
}

export default function HotelsScreen() {
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [hotelName, setHotelName] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [manualCoordinates, setManualCoordinates] =
    useState<Coordinates | null>(null);

  const loadHotels = useCallback(async () => {
    const { data, error } = await supabase
      .from('hotels')
      .select(
        'id, name, maps_url, city, status, latitude, longitude'
      )
      .order('created_at', { ascending: false });

    if (error) {
      Alert.alert('تعذر تحميل الفنادق', error.message);
    } else {
      setHotels(data ?? []);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadHotels();
  }, [loadHotels]);

  const resetForm = () => {
    setHotelName('');
    setMapsUrl('');
    setManualCoordinates(null);
    setEditingId(null);
    setShowMapPicker(false);
    setShowForm(false);
  };

  const openAddForm = () => {
    setHotelName('');
    setMapsUrl('');
    setManualCoordinates(null);
    setEditingId(null);
    setShowMapPicker(false);
    setShowForm(true);
  };

  const openEditForm = (hotel: Hotel) => {
    setHotelName(hotel.name);
    setMapsUrl(hotel.maps_url ?? '');
    setManualCoordinates(
      hotel.latitude !== null && hotel.longitude !== null
        ? {
            latitude: hotel.latitude,
            longitude: hotel.longitude,
          }
        : null
    );
    setEditingId(hotel.id);
    setShowMapPicker(false);
    setShowForm(true);
  };

  const saveHotel = async () => {
    const name = hotelName.trim();
    const url = mapsUrl.trim();

    if (!name) {
      Alert.alert('تنبيه', 'اكتبي اسم الفندق أولًا.');
      return;
    }

    if (url && !/^https?:\/\/\S+$/i.test(url)) {
      Alert.alert('رابط غير صحيح', 'تأكدي من نسخ رابط Google Maps كاملًا.');
      return;
    }

    const coordinates =
      manualCoordinates ?? (url ? extractCoordinates(url) : null);

    if (!coordinates) {
      Alert.alert(
        'موقع الفندق مطلوب',
        'لم نتمكن من استخراج الإحداثيات من الرابط. اختاري موقع الفندق يدويًا على الخريطة.'
      );
      setShowMapPicker(true);
      return;
    }

    setSaving(true);

    const values = {
      name,
      maps_url: url || null,
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
    };

    const result = editingId
      ? await supabase
          .from('hotels')
          .update(values)
          .eq('id', editingId)
      : await supabase.from('hotels').insert({
          ...values,
          city: 'مكة المكرمة',
          status: 'active',
        });

    setSaving(false);

    if (result.error) {
      Alert.alert(
        editingId ? 'تعذر تعديل الفندق' : 'تعذر حفظ الفندق',
        result.error.message
      );
      return;
    }

    const wasEditing = Boolean(editingId);

    resetForm();
    await loadHotels();

    Alert.alert(
      wasEditing ? 'تم التعديل' : 'تمت الإضافة',
      'تم حفظ بيانات الفندق وموقعه بنجاح.'
    );
  };

  const confirmDelete = (hotel: Hotel) => {
    Alert.alert(
      'تأكيد حذف الفندق',
      `هل أنتِ متأكدة من حذف "${hotel.name}"؟`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف الفندق',
          style: 'destructive',
          onPress: () => {
            void deleteHotel(hotel);
          },
        },
      ]
    );
  };

  const deleteHotel = async (hotel: Hotel) => {
    setDeletingId(hotel.id);

    const { error } = await supabase
      .from('hotels')
      .delete()
      .eq('id', hotel.id);

    setDeletingId(null);

    if (error) {
      Alert.alert(
        'تعذر حذف الفندق',
        'قد يكون الفندق مرتبطًا بمهام أو بلاغات.\n\n' + error.message
      );
      return;
    }

    if (editingId === hotel.id) {
      resetForm();
    }

    await loadHotels();
    Alert.alert('تم الحذف', 'تم حذف الفندق بنجاح.');
  };

  const handleMapPress = (event: {
    nativeEvent: { coordinate: Coordinates };
  }) => {
    setManualCoordinates(event.nativeEvent.coordinate);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>رجوع</Text>
        </Pressable>

        <View style={styles.headerTitle}>
          <Text style={styles.brand}>مَيدان</Text>
          <Text style={styles.pageTitle}>إدارة الفنادق</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Text style={styles.sectionTitle}>فنادق مكة المكرمة</Text>

          <Pressable onPress={openAddForm} style={styles.addButton}>
            <Text style={styles.addButtonText}>+ إضافة فندق</Text>
          </Pressable>
        </View>

        {showForm && (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>
              {editingId ? 'تعديل بيانات الفندق' : 'بيانات الفندق الجديد'}
            </Text>

            <Text style={styles.label}>اسم الفندق</Text>
            <TextInput
              value={hotelName}
              onChangeText={setHotelName}
              placeholder="مثال: فندق ..."
              placeholderTextColor="#91A69D"
              style={styles.input}
              textAlign="right"
            />

            <Text style={styles.label}>رابط الموقع من Google Maps</Text>
            <TextInput
              value={mapsUrl}
              onChangeText={setMapsUrl}
              placeholder="الصقي رابط موقع الفندق هنا"
              placeholderTextColor="#91A69D"
              style={styles.input}
              textAlign="left"
              autoCapitalize="none"
              keyboardType="url"
            />

            <Text style={styles.helper}>
              سنحاول استخراج الإحداثيات من الرابط تلقائيًا.
              إذا لم ينجح ذلك، حددي الموقع على الخريطة.
            </Text>

            <Pressable
              onPress={() => setShowMapPicker(!showMapPicker)}
              style={styles.locationButton}
            >
              <Text style={styles.locationButtonText}>
                {showMapPicker ? 'إخفاء الخريطة' : 'تحديد الموقع يدويًا على الخريطة'}
              </Text>
            </Pressable>

            {showMapPicker && (
              <View style={styles.pickerContainer}>
                <Text style={styles.pickerTitle}>
                  اضغطي على موقع الفندق في مكة
                </Text>

                <MapView
                  style={styles.pickerMap}
                  initialRegion={MECCA_REGION}
                  onPress={handleMapPress}
                >
                  {manualCoordinates && (
                    <Marker
                      coordinate={manualCoordinates}
                      title={hotelName || 'موقع الفندق'}
                      description="الموقع الذي حددتِه"
                      pinColor="#D5B979"
                    />
                  )}
                </MapView>

                <Text style={styles.coordinatesText}>
                  {manualCoordinates
                    ? `خط العرض: ${manualCoordinates.latitude.toFixed(6)}\nخط الطول: ${manualCoordinates.longitude.toFixed(6)}`
                    : 'لم يتم تحديد الموقع بعد'}
                </Text>

                <Text style={styles.helper}>
                  يمكنك تحريك الخريطة والتكبير، ثم الضغط على الموقع الصحيح.
                </Text>
              </View>
            )}

            <Pressable
              onPress={saveHotel}
              disabled={saving}
              style={[styles.saveButton, saving && styles.disabledButton]}
            >
              <Text style={styles.saveButtonText}>
                {saving
                  ? 'جارٍ الحفظ...'
                  : editingId
                    ? 'حفظ التعديلات'
                    : 'حفظ الفندق'}
              </Text>
            </Pressable>

            <Pressable onPress={resetForm} style={styles.cancelButton}>
              <Text style={styles.cancelButtonText}>إلغاء</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.listHeading}>
          <Text style={styles.sectionTitle}>قائمة الفنادق</Text>
          <Text style={styles.count}>{hotels.length} فندق</Text>
        </View>

        {loading ? (
          <ActivityIndicator
            size="large"
            color="#D5B979"
            style={styles.loader}
          />
        ) : hotels.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              لا توجد فنادق مضافة حتى الآن.
            </Text>
            <Text style={styles.emptyHint}>
              ابدئي بإضافة أول فندق إلى ميدان.
            </Text>
          </View>
        ) : (
          hotels.map((hotel) => (
            <View key={hotel.id} style={styles.hotelCard}>
              <View style={styles.hotelInfo}>
                <Text style={styles.hotelName}>{hotel.name}</Text>
                <Text style={styles.hotelCity}>{hotel.city}</Text>

                <Text style={styles.hotelStatus}>
                  ● {hotel.status === 'active' ? 'نشط' : 'غير نشط'}
                </Text>

                <Text style={styles.locationHint}>
                  {hotel.latitude !== null && hotel.longitude !== null
                    ? 'تم تحديد الموقع'
                    : 'الموقع غير محدد'}
                </Text>

                <View style={styles.actionsRow}>
                  <Pressable
                    onPress={() => openEditForm(hotel)}
                    disabled={deletingId !== null || saving}
                    style={styles.editButton}
                  >
                    <Text style={styles.editButtonText}>تعديل</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => confirmDelete(hotel)}
                    disabled={deletingId !== null || saving}
                    style={styles.deleteButton}
                  >
                    <Text style={styles.deleteButtonText}>
                      {deletingId === hotel.id ? 'جارٍ الحذف...' : 'حذف'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.hotelIcon}>
                <Text style={styles.hotelIconText}>⌂</Text>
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
    paddingBottom: 40,
  },
  topRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 20,
  },
  sectionTitle: {
    color: '#F3F0E7',
    fontSize: 17,
    fontWeight: 'bold',
  },
  addButton: {
    backgroundColor: '#D5B979',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  addButtonText: {
    color: '#103D35',
    fontSize: 12,
    fontWeight: 'bold',
  },
  formCard: {
    backgroundColor: '#194A40',
    borderRadius: 16,
    padding: 17,
    marginBottom: 25,
    borderWidth: 1,
    borderColor: '#42665B',
  },
  formTitle: {
    color: '#D5B979',
    fontSize: 17,
    fontWeight: 'bold',
    textAlign: 'right',
    marginBottom: 18,
  },
  label: {
    color: '#F3F0E7',
    fontSize: 13,
    textAlign: 'right',
    marginBottom: 8,
    marginTop: 12,
  },
  input: {
    backgroundColor: '#103D35',
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 10,
    color: '#F3F0E7',
    paddingHorizontal: 13,
    paddingVertical: 13,
    fontSize: 13,
  },
  helper: {
    color: '#A9BCB3',
    fontSize: 11,
    textAlign: 'right',
    marginTop: 9,
    lineHeight: 19,
  },
  locationButton: {
    borderWidth: 1,
    borderColor: '#D5B979',
    borderRadius: 10,
    padding: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  locationButtonText: {
    color: '#D5B979',
    fontSize: 13,
    fontWeight: '600',
  },
  pickerContainer: {
    marginTop: 15,
    borderRadius: 12,
    overflow: 'hidden',
  },
  pickerTitle: {
    color: '#F3F0E7',
    fontSize: 13,
    textAlign: 'right',
    marginBottom: 10,
  },
  pickerMap: {
    height: 240,
    borderRadius: 12,
  },
  coordinatesText: {
    color: '#D5B979',
    fontSize: 11,
    textAlign: 'right',
    lineHeight: 20,
    marginTop: 10,
  },
  saveButton: {
    backgroundColor: '#D5B979',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  disabledButton: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: '#103D35',
    fontSize: 14,
    fontWeight: 'bold',
  },
  cancelButton: {
    borderWidth: 1,
    borderColor: '#789087',
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  cancelButtonText: {
    color: '#C5D1CB',
    fontSize: 13,
  },
  listHeading: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  count: {
    color: '#D5B979',
    fontSize: 12,
  },
  hotelCard: {
    backgroundColor: '#194A40',
    borderWidth: 1,
    borderColor: '#42665B',
    borderRadius: 14,
    padding: 16,
    marginBottom: 11,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hotelInfo: {
    flex: 1,
    alignItems: 'flex-end',
  },
  hotelName: {
    color: '#F3F0E7',
    fontSize: 16,
    fontWeight: 'bold',
  },
  hotelCity: {
    color: '#C5D1CB',
    fontSize: 12,
    marginTop: 6,
  },
  hotelStatus: {
    color: '#D5B979',
    fontSize: 11,
    marginTop: 8,
  },
  locationHint: {
    color: '#A9BCB3',
    fontSize: 10,
    marginTop: 5,
  },
  actionsRow: {
    flexDirection: 'row-reverse',
    gap: 9,
    marginTop: 13,
  },
  editButton: {
    backgroundColor: '#D5B979',
    borderRadius: 8,
    paddingHorizontal: 17,
    paddingVertical: 8,
  },
  editButtonText: {
    color: '#103D35',
    fontSize: 12,
    fontWeight: 'bold',
  },
  deleteButton: {
    borderWidth: 1,
    borderColor: '#D88C82',
    borderRadius: 8,
    paddingHorizontal: 17,
    paddingVertical: 8,
  },
  deleteButtonText: {
    color: '#F0A69A',
    fontSize: 12,
    fontWeight: 'bold',
  },
  hotelIcon: {
    width: 43,
    height: 43,
    borderRadius: 12,
    backgroundColor: '#D5B979',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  hotelIconText: {
    color: '#103D35',
    fontSize: 25,
  },
  emptyCard: {
    backgroundColor: '#194A40',
    borderRadius: 14,
    padding: 25,
    alignItems: 'center',
  },
  emptyText: {
    color: '#F3F0E7',
    fontSize: 14,
    textAlign: 'center',
  },
  emptyHint: {
    color: '#A9BCB3',
    fontSize: 12,
    marginTop: 9,
  },
  loader: {
    marginTop: 30,
  },
});
