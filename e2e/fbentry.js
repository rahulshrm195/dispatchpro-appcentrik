import { getAuth as _getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFirestore as _getFirestore, initializeFirestore as _initializeFirestore, connectFirestoreEmulator } from 'firebase/firestore';
export * from 'firebase/app';
export * from 'firebase/auth';
export * from 'firebase/firestore';
const done = new WeakSet();
export function getAuth(app) { const a = _getAuth(app); if (!done.has(a)) { done.add(a); connectAuthEmulator(a, 'http://127.0.0.1:9099', { disableWarnings: true }); } return a; }
export function getFirestore(app) { const d = _getFirestore(app); if (!done.has(d)) { done.add(d); connectFirestoreEmulator(d, '127.0.0.1', 8080); } return d; }
export function initializeFirestore(app, settings) { const d = _initializeFirestore(app, settings); if (!done.has(d)) { done.add(d); connectFirestoreEmulator(d, '127.0.0.1', 8080); } return d; }
