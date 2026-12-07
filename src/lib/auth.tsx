import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider, linkWithPopup, onAuthStateChanged, signInAnonymously, signInWithPopup, signOut as fbSignOut,
  updateProfile, type User,
} from 'firebase/auth';
import { auth, firebaseConfigured } from './firebase';

interface AuthState {
  user: User | null;
  ready: boolean;
  name: string;
  setName: (n: string) => Promise<void>;
  ensureSignedIn: () => Promise<User>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  error: string | null;
}

const Ctx = createContext<AuthState | null>(null);
const NAME_KEY = 'tripsplit:name';

function readName() {
  try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [name, setNameState] = useState(readName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseConfigured) {
      setError('Firebase is not configured. Copy .env.example to .env and fill in your project keys.');
      setReady(true);
      return;
    }
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u?.displayName && !readName()) setNameState(u.displayName);
      setReady(true);
    });
  }, []);

  const ensureSignedIn = async () => {
    if (auth.currentUser) return auth.currentUser;
    try {
      const c = await signInAnonymously(auth);
      return c.user;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Could not sign in: ${msg}`);
      throw e;
    }
  };

  const setName = async (n: string) => {
    const v = n.trim();
    setNameState(v);
    try { localStorage.setItem(NAME_KEY, v); } catch { /* private mode */ }
    if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: v }).catch(() => {});
  };

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    if (auth.currentUser?.isAnonymous) {
      // keep the same uid so all trips stay attached to this person
      try {
        await linkWithPopup(auth.currentUser, provider);
        await auth.currentUser.reload();
        setUser({ ...auth.currentUser } as User);
        return;
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code !== 'auth/credential-already-in-use') throw e;
      }
    }
    await signInWithPopup(auth, provider);
  };

  const signOut = async () => {
    await fbSignOut(auth);
  };

  return (
    <Ctx.Provider value={{ user, ready, name, setName, ensureSignedIn, signInWithGoogle, signOut, error }}>
      {children}
    </Ctx.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}
