import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase'; // Import auth from your firebase.ts file
import { Loader2 } from 'lucide-react';
import { AccountRole, normalizeAccountRole, resolveAccountRole } from '../utils/authRole';

export type { AccountRole };

// Define the shape of your context
interface AuthContextType {
  currentUser: User | null;
  loading: boolean;
  userRole: AccountRole | null;
  setPendingRole: (role: AccountRole | null) => void;
}

// Create the context
const AuthContext = createContext<AuthContextType>({ 
  currentUser: null, 
  loading: true,
  userRole: null,
  setPendingRole: () => {},
});

// Create a custom hook to easily use the context
export const useAuth = () => {
  return useContext(AuthContext);
};

// Create the AuthProvider component
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState<AccountRole | null>(null);
  const pendingRoleRef = useRef<AccountRole | null>(null);

  const setPendingRole = useCallback((role: AccountRole | null) => {
    pendingRoleRef.current = role;
  }, []);

  useEffect(() => {
    // This is the magic! Firebase checks the user's login state
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      console.log("Auth state changed, user:", user ? user.email : 'null');

      if (!user) {
        pendingRoleRef.current = null;
        setUserRole(null);
        setCurrentUser(null);
        setLoading(false);
        return;
      }

      const requestedRole = pendingRoleRef.current;
      pendingRoleRef.current = null;
      let resolvedRole: AccountRole = normalizeAccountRole(requestedRole);

      try {
        const profileRef = doc(db, 'users', user.uid);
        const profileSnap = await getDoc(profileRef);
        const exists = profileSnap.exists();

        resolvedRole = resolveAccountRole({
          profileExists: exists,
          existingRole: exists ? profileSnap.data()?.role : undefined,
          requestedRole,
        });

        if (!exists) {
          await setDoc(profileRef, {
            uid: user.uid,
            email: user.email || '',
            role: resolvedRole,
            createdAt: serverTimestamp(),
            lastLogin: serverTimestamp()
          });
        } else {
          await setDoc(profileRef, { lastLogin: serverTimestamp() }, { merge: true });
        }
      } catch (error) {
        console.error('Failed to load user profile:', error);
      } finally {
        setUserRole(resolvedRole);
        setCurrentUser(user);
        setLoading(false);
      }
    });

    // Cleanup the listener when the component unmounts
    return unsubscribe;
  }, []);

  // Show a full-screen loader while Firebase is checking the user's status
  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-blue-600" />
      </div>
    );
  }

  // Once loading is done, provide the user status to the rest of the app
  const value = {
    currentUser,
    loading,
    userRole,
    setPendingRole
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};