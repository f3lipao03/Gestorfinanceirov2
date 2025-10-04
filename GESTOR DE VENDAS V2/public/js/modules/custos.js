import { db } from '../config/firebase.js';
import { collection, addDoc, doc, deleteDoc, serverTimestamp, Timestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showToast, openModal, closeModal } from '../utils/ui.js';
import { formatCurrency } from '../utils/formatters.js';
import { state as appState } from '../services/store.js';

async function saveCost(e) {
    e.preventDefault();

    const description = document.getElementById('cost-description').value;
    const value = parseFloat(document.getElementById('cost-value').value);
    const dateInput = document.getElementById('cost-date').value;

    if (!description || isNaN(value) || !dateInput) {
        showToast('Por favor, preencha todos os campos.', 'error');
        return;
    }

    // Convert string date 'YYYY-MM-DD' to a JavaScript Date object at the start of the day in local time
    const [year, month, day] = dateInput.split('-').map(Number);
    const localDate = new Date(year, month - 1, day);

    const costData = {
        description,
        value,
        // Use the local date to create the Firestore Timestamp
        createdAt: Timestamp.fromDate(localDate),
        recordedAt: serverTimestamp()
    };

    try {
        const costsCollection = collection(db, 'users', appState.currentUserId, 'extra_costs');
        await addDoc(costsCollection, costData);
        showToast('Custo adicionado com sucesso!');
        e.target.reset();
        document.getElementById('cost-date').valueAsDate = new Date();
    } catch (error) {
        console.error("Erro ao salvar custo: ", error);
        showToast('Erro ao salvar o custo.', 'error');
    }
}


function renderCosts() {
    const tableBody = document.getElementById('costs-table-body');
    if (!tableBody) return;

    const costs = appState.allExtraCosts || [];
    tableBody.innerHTML = '';

    if (costs.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="4" class="text-center p-4 text-gray-500">Nenhum custo registrado.</td></tr>`;
        return;
    }

    // Sort costs by date, most recent first
    costs.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    costs.forEach(cost => {
        const tr = document.createElement('tr');
        tr.className = 'border-b border-gray-200 dark:border-gray-700';

        const date = cost.createdAt?.toDate().toLocaleDateString('pt-BR', {timeZone: 'UTC'}) || 'N/A';

        tr.innerHTML = `
            <td class="p-3">${date}</td>
            <td class="p-3 font-medium">${cost.description}</td>
            <td class="p-3 text-right text-red-500 dark:text-red-400 font-semibold">${formatCurrency(cost.value)}</td>
            <td class="p-3 text-center">
                <button data-id="${cost.id}" class="text-red-400 hover:text-red-600 p-1 delete-cost-btn"><i class="fas fa-trash"></i></button>
            </td>
        `;
        tableBody.appendChild(tr);
    });

    document.querySelectorAll('.delete-cost-btn').forEach(button => {
        button.addEventListener('click', (e) => {
            const costId = e.currentTarget.dataset.id;
            handleDeleteCost(costId);
        });
    });
}


function handleDeleteCost(costId) {
    const confirmBtn = document.getElementById('confirm-action-btn');
    document.getElementById('confirmation-message').textContent = 'Tem a certeza que quer eliminar este custo?';
    
    openModal('confirmation-modal');

    confirmBtn.onclick = async () => {
        try {
            await deleteDoc(doc(db, 'users', appState.currentUserId, 'extra_costs', costId));
            showToast('Custo eliminado com sucesso.');
        } catch (error) {
            showToast('Erro ao eliminar o custo.', 'error');
        } finally {
            closeModal();
        }
    };
}


export function initCustos() {
    const costForm = document.getElementById('cost-form');
    if(costForm) {
        costForm.addEventListener('submit', saveCost);
        // Set default date to today
        document.getElementById('cost-date').valueAsDate = new Date();
    }
    // Initial render
    renderCosts();
}

// Function to be called from main.js when data changes
export function updateCustosView() {
    renderCosts();
}
