// Configuración pública del SDK web de Firebase.
// La apiKey de Firebase no es un secreto: está diseñada para usarse en el cliente.
// La seguridad real la dan Firebase Auth + las reglas de Firestore.
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyDbJJaxnYTr1y94Btpr62TzuB3nKQzpzTg",
  authDomain: "scorelabs-625a4.firebaseapp.com",
  projectId: "scorelabs-625a4",
  storageBucket: "scorelabs-625a4.firebasestorage.app",
  messagingSenderId: "195866875500",
  appId: "1:195866875500:web:83f1a42eb0ef78c8ddea49",
  measurementId: "G-KZL23NS4F9"
};

try {
  if (window.firebase) {
    if (!firebase.apps.length) {
      firebase.initializeApp(window.FIREBASE_CONFIG);
    }
    window.fbAuth = firebase.auth();
    window.fbDb = firebase.firestore();
    // La sesión no se guarda en el dispositivo: cada vez que se abre o recarga
    // el sistema se deben ingresar usuario y contraseña. El cierre por
    // inactividad y el resto del funcionamiento siguen igual dentro de la página.
    window.fbAuthPersistenceReady = window.fbAuth
      .setPersistence(firebase.auth.Auth.Persistence.NONE)
      .catch(function (error) {
        console.error('No se pudo configurar la persistencia de sesión:', error);
      });
  } else {
    console.error('Firebase SDK no disponible: revise los scripts CDN.');
  }
} catch (error) {
  console.error('Error inicializando Firebase:', error);
}
