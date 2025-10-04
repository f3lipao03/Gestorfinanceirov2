import { collection, onSnapshot, query, orderBy } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { db } from '../config/firebase.js';

// O objeto 'state' centraliza todos os dados da aplicação
export const state = {
    currentUserId: null,
    allSales: [],
    allProducts: [],
    userSettings: {},
};

let salesUnsubscribe = null;
let productsUnsubscribe = null;
let settingsUnsubscribe = null;

// Anexa os listeners do Firestore para ouvir mudanças em tempo real
export function attachFirestoreListeners(callbacks) {
    if (!state.currentUserId) return;

    // Listener para Vendas
    const salesQuery = query(collection(db, 'users', state.currentUserId, 'sales'), orderBy('createdAt', 'desc'));
    salesUnsubscribe = onSnapshot(salesQuery, (snapshot) => {
        state.allSales = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        if (callbacks.onDataChanged) callbacks.onDataChanged('sales');
    });

    // Listener para Produtos
    const productsQuery = query(collection(db, 'users', state.currentUserId, 'products'), orderBy('name', 'asc'));
    productsUnsubscribe = onSnapshot(productsQuery, (snapshot) => {
        state.allProducts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        if (callbacks.onDataChanged) callbacks.onDataChanged('products');
    });

    // Listener para Configurações do Usuário
    const settingsQuery = collection(db, 'users', state.currentUserId, 'settings');
    settingsUnsubscribe = onSnapshot(settingsQuery, (snapshot) => {
        if (!snapshot.empty) {
            // Assume que há apenas um documento de configuração, 'user_settings'
            const userSettingsDoc = snapshot.docs.find(doc => doc.id === 'user_settings');
            if (userSettingsDoc) {
                state.userSettings = userSettingsDoc.data();
            }
        }
        if (callbacks.onDataChanged) callbacks.onDataChanged('settings');
    });
}

// Desconecta os listeners quando o usuário faz logout
export function detachFirestoreListeners() {
    if (salesUnsubscribe) salesUnsubscribe();
    if (productsUnsubscribe) productsUnsubscribe();
    if (settingsUnsubscribe) settingsUnsubscribe();
    // Limpa o estado local para evitar mostrar dados do usuário anterior
    state.allSales = [];
    state.allProducts = [];
    state.userSettings = {};
}
