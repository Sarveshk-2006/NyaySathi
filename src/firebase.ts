import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { env } from "./config/env";

if (!env.firebaseConfigured) {
  console.error(
    `[Firebase] Cannot initialize Firebase cleanly because required variables are missing: ${env.missingFirebaseVars.join(', ')}. ` +
      'Authentication and Firestore features will fail until VITE_FIREBASE_* variables are configured.'
  );
}

const app = initializeApp(env.firebase);
const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
