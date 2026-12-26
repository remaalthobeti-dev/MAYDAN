
import { router } from 'expo-router';

import {
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';


export default function HomeScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={styles.content}>
        <View style={styles.logoContainer}>
          <View style={styles.logoIcon}>
            <Text style={styles.logoLetter}>م</Text>
          </View>
          <Text style={styles.logoText}>مَيدان</Text>
          <Text style={styles.englishName}>M A Y D A N</Text>
        </View>

        <View style={styles.welcome}>
          <Text style={styles.welcomeTitle}>
            أهلًا بك في ميدان
          </Text>
          <Text style={styles.description}>
            منصة العمل الميداني الذكية
            {'\n'}
            لإدارة ومتابعة العمليات بكفاءة
          </Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            style={styles.primaryButton}
           onPress={() => router.push('/login')}
          >
            <Text style={styles.primaryButtonText}>
              تسجيل الدخول
            </Text>
          </Pressable>

          <Pressable
            style={styles.secondaryButton}
            onPress={() => router.push('/register')}
          >
            <Text style={styles.secondaryButtonText}>
              إنشاء حساب جديد
            </Text>
          </Pressable>
        </View>

        <Text style={styles.footer}>
          ميدان • كفاءة في الميدان، تميز في الإنجاز
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#103D35',
  },
  content: {
    flex: 1,
    paddingHorizontal: 28,
    paddingVertical: 35,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logoContainer: {
    alignItems: 'center',
    marginTop: 45,
  },
  logoIcon: {
    width: 88,
    height: 88,
    borderRadius: 26,
    backgroundColor: '#F3F0E7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 15,
  },
  logoLetter: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#103D35',
  },
  logoText: {
    color: '#F3F0E7',
    fontSize: 38,
    fontWeight: 'bold',
  },
  englishName: {
    color: '#D5B979',
    fontSize: 13,
    marginTop: 8,
    letterSpacing: 4,
  },
  welcome: {
    alignItems: 'center',
    marginTop: 20,
  },
  welcomeTitle: {
    color: '#F3F0E7',
    fontSize: 27,
    fontWeight: 'bold',
    marginBottom: 16,
    textAlign: 'center',
  },
  description: {
    color: '#D5DDD7',
    fontSize: 16,
    lineHeight: 29,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: 14,
    marginBottom: 30,
  },
  primaryButton: {
    backgroundColor: '#D5B979',
    paddingVertical: 18,
    borderRadius: 15,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#103D35',
    fontSize: 17,
    fontWeight: 'bold',
  },
  secondaryButton: {
    borderWidth: 1.5,
    borderColor: '#D5B979',
    paddingVertical: 17,
    borderRadius: 15,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#F3F0E7',
    fontSize: 17,
    fontWeight: '600',
  },
  footer: {
    color: '#B9C9C0',
    fontSize: 11,
    textAlign: 'center',
  },

});

