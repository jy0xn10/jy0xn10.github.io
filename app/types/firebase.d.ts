import type { Auth } from 'firebase/auth'
import type { Firestore } from 'firebase/firestore'
import type { Database } from 'firebase/database'

declare module '#app' {
  interface NuxtApp {
    $auth: Auth
    $db: Firestore
    $rt: Database
  }
}

declare module 'vue' {
  interface ComponentCustomProperties {
    $auth: Auth
    $db: Firestore
    $rt: Database
  }
}

export {}
