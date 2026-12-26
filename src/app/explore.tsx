import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const features = [
  { title: 'إدارة الفنادق', detail: 'تسجيل الفنادق ومواقعها ومتابعة بياناتها.' },
  { title: 'الفريق الميداني', detail: 'متابعة العاملين والمهام والمناوبات.' },
  { title: 'البلاغات والتقارير', detail: 'توثيق الملاحظات ميدانيًا ومراجعتها.' },
  { title: 'المتابعة التشغيلية', detail: 'عرض مؤشرات العمل وحالة التنفيذ.' },
];

export default function ExploreScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.brandMark}><Text style={styles.mark}>م</Text></View>
        <Text style={styles.brand}>مَيدان</Text>
        <Text style={styles.english}>M A Y D A N</Text>
        <Text style={styles.title}>منصة العمل الميداني الذكية</Text>
        <Text style={styles.description}>
          منصة موحدة لتنظيم ومتابعة العمليات الميدانية للفنادق في مكة المكرمة.
        </Text>
        <Text style={styles.section}>ماذا يقدم ميدان؟</Text>
        {features.map((feature) => (
          <View key={feature.title} style={styles.card}>
            <Text style={styles.cardTitle}>{feature.title}</Text>
            <Text style={styles.cardDetail}>{feature.detail}</Text>
          </View>
        ))}
        <Text style={styles.footer}>ميدان • كفاءة في الميدان، تميز في الإنجاز</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#103D35' },
  content: { flexGrow: 1, padding: 26, alignItems: 'stretch' },
  brandMark: { alignSelf: 'center', width: 68, height: 68, borderRadius: 20, backgroundColor: '#F3F0E7', alignItems: 'center', justifyContent: 'center', marginTop: 28 },
  mark: { color: '#103D35', fontSize: 38, fontWeight: 'bold' },
  brand: { color: '#F3F0E7', fontSize: 34, fontWeight: 'bold', textAlign: 'center', marginTop: 12 },
  english: { color: '#D5B979', fontSize: 11, letterSpacing: 4, textAlign: 'center', marginTop: 5 },
  title: { color: '#F3F0E7', fontSize: 22, fontWeight: 'bold', textAlign: 'right', marginTop: 42 },
  description: { color: '#D5DDD7', fontSize: 15, lineHeight: 27, textAlign: 'right', marginTop: 10 },
  section: { color: '#D5B979', fontSize: 18, fontWeight: 'bold', textAlign: 'right', marginTop: 30, marginBottom: 12 },
  card: { backgroundColor: '#194A40', borderWidth: 1, borderColor: '#35665A', borderRadius: 15, padding: 17, marginBottom: 12 },
  cardTitle: { color: '#F3F0E7', fontSize: 16, fontWeight: 'bold', textAlign: 'right' },
  cardDetail: { color: '#C5D1CB', fontSize: 14, lineHeight: 24, textAlign: 'right', marginTop: 6 },
  footer: { color: '#B9C9C0', fontSize: 11, textAlign: 'center', marginTop: 24, marginBottom: 18 },
});
