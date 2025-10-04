import { db } from './config/firebase.js';
import { doc, setDoc, collection, onSnapshot, getDocs } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getAuth, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { initAuth } from './services/auth.js';
import { state, attachFirestoreListeners, detachFirestoreListeners } from './services/store.js';
import { showToast, openModal, closeModal, setupModalClosers } from './utils/ui.js';

import { initVendas, applySalesFilter } from './modules/vendas.js';
import { initProdutos, renderProdutos, renderSuppliersInProdutos } from './modules/produtos.js';
import { initPedidos, renderPedidos } from './modules/pedidos.js';
import { initCalculadora } from './modules/calculadora.js';
import { initInsights } from './modules/Insights.js';
import { initCustos, updateCustosView } from './modules/custos.js';
// Importa a função de renderização diretamente para que main.js possa chamá-la.
import { initNfeContador, renderNfeComparison } from './modules/nfe-contador.js';


const auth = getAuth();
let unsubscribeFromOrders = null;
let unsubscribeFromSuppliers = null;
let unsubscribeFromExtraCosts = null;
let activeTabId = 'insights'; // Variável para rastrear a aba ativa

function updateBusinessInfo() {
    if(!state.userSettings) return;
    const nameEl = document.getElementById('business-name');
    const logoEl = document.getElementById('business-logo');
    nameEl.textContent = state.userSettings.businessName || 'Meu Negócio';
    logoEl.src = state.userSettings.logoUrl || 'https://placehold.co/48x48/e2e8f0/475569?text=Logo';
}

function updateUI() {
    if (!state.currentUserId) return;
    
    updateBusinessInfo();
    
    // Funções de atualização que podem ser chamadas a qualquer momento
    renderSuppliersInProdutos(state.allSuppliers);
    
    // Renderiza o conteúdo apenas da aba que está atualmente visível
    switch (activeTabId) {
        case 'insights':
            initInsights();
            break;
        case 'vendas':
            applySalesFilter();
            break;
        case 'produtos':
            renderProdutos(state.allProducts);
            break;
        case 'pedidos':
            renderPedidos();
            break;
        case 'custos':
            updateCustosView();
            break;
        case 'nfe-contador':
            renderNfeComparison();
            break;
    }
}

function setupNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    const pageContents = document.querySelectorAll('.page-content');
    
    pageContents.forEach(p => p.classList.add('hidden'));
    document.getElementById('insights').classList.remove('hidden');
    document.querySelector('.nav-link[data-target="insights"]').classList.add('active');


    navLinks.forEach(link => {
        link.addEventListener('click', e => {
            e.preventDefault();
            const targetId = link.dataset.target;
            activeTabId = targetId; // Atualiza a aba ativa

            pageContents.forEach(p => p.classList.add('hidden'));
            const targetPage = document.getElementById(targetId);
            if(targetPage) {
                targetPage.classList.remove('hidden');
            }

            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            
            // Após a aba se tornar visível, chama a função de atualização apropriada.
            updateUI();
        });
    });
}

function setupGlobalEventListeners() {
    document.getElementById('theme-toggle').addEventListener('click', () => {
        const html = document.documentElement;
        html.classList.toggle('dark');
        localStorage.setItem('theme', html.classList.contains('dark') ? 'dark' : 'light');
    });

     document.getElementById('logout-btn').addEventListener('click', async () => {
        try {
            await signOut(auth);
        } catch (error) {
            showToast('Erro ao sair.', 'error');
        }
    });

    document.getElementById('business-name').addEventListener('blur', async (e) => {
        const newName = e.target.innerText.trim();
        if (newName && newName !== (state.userSettings.businessName || 'Meu Negócio')) {
            try {
                const settingsRef = doc(db, 'users', state.currentUserId, 'settings', 'user_settings');
                await setDoc(settingsRef, { businessName: newName }, { merge: true });
                showToast('Nome da empresa atualizado!');
            } catch (error) {
                showToast('Erro ao atualizar o nome.', 'error');
            }
        } else {
            e.target.innerText = state.userSettings.businessName || 'Meu Negócio';
        }
    });
    
    document.getElementById('logo-container').addEventListener('click', () => {
        const input = document.getElementById('logo-url-input');
        input.value = state.userSettings.logoUrl || '';
        openModal('logo-url-modal');
    });

    document.getElementById('logo-url-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const newUrl = document.getElementById('logo-url-input').value;
        try {
            const settingsRef = doc(db, 'users', state.currentUserId, 'settings', 'user_settings');
            await setDoc(settingsRef, { logoUrl: newUrl }, { merge: true });
            showToast('Logo atualizada com sucesso!');
            closeModal();
        } catch (error) {
            showToast('Erro ao atualizar a logo.', 'error');
        }
    });

    document.getElementById('edit-company-info-btn').addEventListener('click', () => {
        document.getElementById('company-razao-social').value = state.userSettings.razaoSocial || '';
        document.getElementById('company-cnpj').value = state.userSettings.cnpj || '';
        document.getElementById('company-endereco').value = state.userSettings.endereco || '';
        document.getElementById('company-contato').value = state.userSettings.contato || '';
        openModal('company-info-modal');
    });

    document.getElementById('company-info-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
            razaoSocial: document.getElementById('company-razao-social').value,
            cnpj: document.getElementById('company-cnpj').value,
            endereco: document.getElementById('company-endereco').value,
            contato: document.getElementById('company-contato').value,
        };

        try {
            const settingsRef = doc(db, 'users', state.currentUserId, 'settings', 'user_settings');
            await setDoc(settingsRef, data, { merge: true });
            showToast('Informações da empresa atualizadas!');
            closeModal();
        } catch (error) {
            showToast('Erro ao salvar as informações.', 'error');
        }
    });

    document.getElementById('cancel-action-btn').addEventListener('click', () => closeModal());
}


async function handleLogin(user) {
    state.currentUserId = user.uid;
    document.getElementById('user-email').textContent = user.email;
    
    const dataChangeCallbacks = {
        onDataChanged: (collectionName, data) => {
            updateUI();
        }
    };
    attachFirestoreListeners(dataChangeCallbacks);

    const ordersCollectionRef = collection(db, 'users', user.uid, 'supplier_orders');
    unsubscribeFromOrders = onSnapshot(ordersCollectionRef, (snapshot) => {
        const ordersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        state.allSupplierOrders = ordersData;
        updateUI();
    });

    const suppliersCollectionRef = collection(db, 'users', user.uid, 'suppliers');
    unsubscribeFromSuppliers = onSnapshot(suppliersCollectionRef, (snapshot) => {
        const suppliersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        state.allSuppliers = suppliersData;
        updateUI();
    });

    const extraCostsCollectionRef = collection(db, 'users', user.uid, 'extra_costs');
    unsubscribeFromExtraCosts = onSnapshot(extraCostsCollectionRef, (snapshot) => {
        const costsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        state.allExtraCosts = costsData;
        updateUI();
    });
    
    // Carrega os dados da NF-e uma vez no login, sem 'ouvinte' em tempo real
    try {
        const nfeCollectionRef = collection(db, `users/${user.uid}/nfe_data`);
        const querySnapshot = await getDocs(nfeCollectionRef);
        state.allNfeData = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Erro ao carregar dados de NF-e:", error);
        showToast("Não foi possível carregar os dados das notas fiscais.", "error");
    }


    document.getElementById('auth-container').classList.add('hidden');
    document.getElementById('app-container').classList.remove('hidden');

    // As funções de inicialização (init) são chamadas apenas uma vez, no login.
    initVendas();
    initProdutos();
    initPedidos();
    initCalculadora();
    initInsights();
    initCustos();
    initNfeContador();
}

function handleLogout() {
    state.currentUserId = null;
    detachFirestoreListeners();
    if (unsubscribeFromOrders) unsubscribeFromOrders();
    if (unsubscribeFromSuppliers) unsubscribeFromSuppliers();
    if (unsubscribeFromExtraCosts) unsubscribeFromExtraCosts();
    
    document.getElementById('app-container').classList.add('hidden');
    document.getElementById('auth-container').classList.remove('hidden');
}

function main() {
    setupNavigation();
    setupGlobalEventListeners();
    setupModalClosers();
    
    initAuth(handleLogin, handleLogout);
}

main();

