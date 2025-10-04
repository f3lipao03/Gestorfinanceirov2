import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-analytics.js";

const firebaseConfig = {
    apiKey: "AIzaSyDbC4EsFrk7DorwLl6303cLHDr3MHdmHaQ",
    authDomain: "gestorfinanceirov2.firebaseapp.com",
    projectId: "gestorfinanceirov2",
    storageBucket: "gestorfinanceirov2.appspot.com",
    messagingSenderId: "406719983057",
    appId: "1:406719983057:web:4bc1c37dd7e1f4cd3044f0",
    measurementId: "G-RWWV9B7J1V"
};

// Inicializa e exporta as instâncias
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
const analytics = getAnalytics(app);

