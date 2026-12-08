import { Capacitor, registerPlugin } from '@capacitor/core';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

interface NativeGoogleAuthPlugin {
  signIn(options: { serverClientId: string }): Promise<{
    idToken: string;
    email?: string;
    displayName?: string;
    photoUrl?: string;
  }>;
  signOut(): Promise<void>;
  getSigningInfo(): Promise<{
    packageName: string;
    sha1: string;
    sha256: string;
  }>;
}

const NativeGoogleAuth = registerPlugin<NativeGoogleAuthPlugin>('GoogleAuth');

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: Firestore client is offline.');
    }
  }
}

void testConnection();

async function signInNativeAndroid(): Promise<User> {
  const serverClientId = String(firebaseConfig.oAuthClientId || '').trim();
  if (!serverClientId) {
    throw new Error('oAuthClientId belum terpasang di firebase-applet-config.json.');
  }

  try {
    const nativeRes = await NativeGoogleAuth.signIn({ serverClientId });
    if (!nativeRes?.idToken) {
      throw new Error('Google Sign-In tidak mengembalikan ID token.');
    }
    const credential = GoogleAuthProvider.credential(nativeRes.idToken);
    const result = await signInWithCredential(auth, credential);
    return result.user;
  } catch (err: any) {
    const code = String(err?.code || '');
    const rawMsg = String(err?.message || '');
    const lower = rawMsg.toLowerCase();

    if (code === 'CANCELLED' || lower.includes('cancel')) {
      throw new Error('Login Google dibatalkan.');
    }
    if (code === 'PROVIDER_CONFIG') {
      throw new Error(
        'Google Play Services / Credential Manager belum tersedia atau perlu diperbarui di perangkat ini.'
      );
    }
    if (code === 'INTERRUPTED') {
      throw new Error('Proses login Google terputus. Silakan coba lagi.');
    }

    const isLikelyShaOrConfigError =
      code === 'NO_CREDENTIAL' ||
      code === 'CREDENTIAL_ERROR' ||
      lower.includes('developer console') ||
      lower.includes('28444') ||
      lower.includes('10:') ||
      lower.includes('not whitelisted') ||
      lower.includes('reauth') ||
      lower.includes('cannot find a matching credential') ||
      lower.includes('no credentials available');

    if (isLikelyShaOrConfigError) {
      let hint = '';
      try {
        const info = await NativeGoogleAuth.getSigningInfo();
        if (info?.sha1) {
          hint =
            `\nPackage: ${info.packageName}` +
            `\nSHA-1: ${info.sha1}` +
            (info.sha256 ? `\nSHA-256: ${info.sha256}` : '');
        }
      } catch {
        // ignore signing info error
      }
      throw new Error(
        `Login Google native gagal (${rawMsg || code}). Pastikan perangkat sudah login akun Google dan aplikasi Android ini sudah didaftarkan di Firebase Console (${firebaseConfig.projectId}) dengan SHA-1 berikut:${hint}`
      );
    }

    if (code === 'UNIMPLEMENTED') {
      throw new Error('Plugin native GoogleAuth belum ikut ter-build. Rebuild APK terbaru terlebih dahulu.');
    }

    throw new Error(rawMsg || 'Gagal melakukan login Google di APK.');
  }
}

export async function signInWithGooglePopup(): Promise<User> {
  if (Capacitor.isNativePlatform()) {
    return signInNativeAndroid();
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Login dibatalkan karena jendela Google Sign-In ditutup.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Popup Google Sign-In diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
    }
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      throw new Error(
        `Domain ini${host ? ` (${host})` : ''} belum terdaftar di Authorized Domains Firebase Authentication (${firebaseConfig.projectId}).`
      );
    }
    throw new Error(err?.message || 'Gagal melakukan login Google.');
  }
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
  if (Capacitor.isNativePlatform()) {
    await NativeGoogleAuth.signOut().catch(() => undefined);
  }
}
