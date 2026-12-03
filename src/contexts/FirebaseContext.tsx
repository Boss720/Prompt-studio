import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function formatFirebaseAuthError(err: unknown): { title: string; description: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : '';

  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return {
      title: 'Domain not authorized',
      description: `Add "${host}" to Authorized Domains in Firebase Authentication settings, or connect a new Firebase project.`,
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      title: 'Sign-in popup blocked',
      description: 'Please allow popups for this site in your browser and try again.',
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      title: 'Google sign-in not enabled',
      description: 'Enable the Google provider in your Firebase Authentication console.',
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      title: 'Connection problem',
      description: 'Check your internet connection and try signing in again.',
    };
  }

  const raw = err instanceof Error ? err.message : '';
  return {
    title: 'Google sign-in failed',
    description: raw || 'Please try signing in again.',
  };
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      return result.user;
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        return null;
      }
      const formatted = formatFirebaseAuthError(err);
      setAuthError(formatted.description);
      throw err;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOutUser = useCallback(async (): Promise<void> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to sign out right now.';
      setAuthError(message);
      throw err;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        authBusy,
        authError,
        signInWithGoogle,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside a FirebaseProvider');
  }
  return ctx;
}
