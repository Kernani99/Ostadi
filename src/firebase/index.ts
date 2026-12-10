
'use client';

import { firebaseConfig } from '@/firebase/config';
import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendEmailVerification } from 'firebase/auth';
import { getFirestore, initializeFirestore, memoryLocalCache, memoryLruGarbageCollector, type Firestore } from 'firebase/firestore'

// IMPORTANT: DO NOT MODIFY THIS FUNCTION
export function initializeFirebase() {
  if (!getApps().length) {
    // Important! initializeApp() is called without any arguments because Firebase App Hosting
    // integrates with the initializeApp() function to provide the environment variables needed to
    // populate the FirebaseOptions in production. It is critical that we attempt to call initializeApp()
    // without arguments.
    let firebaseApp;
    try {
      // Attempt to initialize via Firebase App Hosting environment variables
      firebaseApp = initializeApp();
    } catch {
      // Outside Firebase App Hosting there are no injected options: fall back to the config object.
      firebaseApp = initializeApp(firebaseConfig);
    }

    return getSdks(firebaseApp);
  }

  // If already initialized, return the SDKs with the already initialized App
  return getSdks(getApp());
}

/**
 * ذاكرة مؤقتة في الذاكرة الحية (LRU) بدل الافتراضية التي تُفرغ بيانات أي صفحة فور مغادرتها:
 * العودة إلى صفحة زرتها تعرض بياناتها فوراً ثم تُحدَّث من الخادم، بدل انتظار الشبكة كل مرة.
 * لا شيء يُكتب على القرص (IndexedDB)، فلا تبقى بيانات التلاميذ على حاسوب مدرسة مشترك بعد الخروج.
 */
function getFirestoreWithCache(firebaseApp: FirebaseApp): Firestore {
  try {
    return initializeFirestore(firebaseApp, {
      localCache: memoryLocalCache({ garbageCollector: memoryLruGarbageCollector({ cacheSizeBytes: 40 * 1024 * 1024 }) }),
    });
  } catch {
    // مهيّأ مسبقاً (إعادة التحميل السريع في التطوير)
    return getFirestore(firebaseApp);
  }
}

export function getSdks(firebaseApp: FirebaseApp) {
  const auth = getAuth(firebaseApp);
  return {
    firebaseApp,
    auth,
    firestore: getFirestoreWithCache(firebaseApp),
    // Exporting auth functions directly for convenience
    createUserWithEmailAndPassword: (email: string, pass: string) => createUserWithEmailAndPassword(auth, email, pass),
    signInWithEmailAndPassword: (email: string, pass: string) => signInWithEmailAndPassword(auth, email, pass),
    signOut: () => signOut(auth),
    sendEmailVerification: (user: import('firebase/auth').User) => sendEmailVerification(user)
  };
}

export * from './provider';
export * from './client-provider';
export * from './firestore/use-collection';
export * from './firestore/use-doc';
export * from './non-blocking-updates';
export * from './errors';
export * from './error-emitter';
