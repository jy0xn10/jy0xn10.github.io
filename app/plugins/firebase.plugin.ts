import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getDatabase } from 'firebase/database'

export default defineNuxtPlugin(() => {
  const firebaseConfig = {
    apiKey: "AIzaSyB6QaVHTwzg75lxhLClLdNTYGLxdCtXA_A",
    authDomain: "homepage-5778f.firebaseapp.com",
    projectId: "homepage-5778f",
    storageBucket: "homepage-5778f.firebasestorage.app",
    messagingSenderId: "725179192613",
    appId: "1:725179192613:web:d76d7907472f6603c776cc",
    measurementId: "G-BQYSSPNP7Q",
    databaseURL: "https://homepage-5778f-default-rtdb.firebaseio.com/"
    };

  const app = initializeApp(firebaseConfig)
  const db = getFirestore(app)
  const rt = getDatabase(app)
  const auth = getAuth(app)

  return {
    provide: {
      db, rt, auth
    }
  }
})
