import { db } from '../config/firebase.js';
import { collection, addDoc, doc, deleteDoc, setDoc, serverTimestamp, getDoc, runTransaction } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showToast, openModal, closeModal } from '../utils/ui.js';
import { formatCurrency } from '../utils/formatters.js';
import { state as appState } from '../services/store.js';

let selectedProduct = null; // Armazena o objeto completo do produto + variação
let currentSalesFilter = 'today'; // O filtro agora começa com 'today' por padrão

// --- Lógica de Cálculo ---
function calculateSaleTotals(saleData, product, variation) {
    const quantity = saleData.quantity || 1;
    const unitPrice = product.salePrice || 0;
    const unitCost = product.costPrice || 0;
    const discountPercentage = saleData.discountPercentage || 0;
    
    const ipiPercent = product.ipiPercentage || 0;
    const icmsPercent = appState.userSettings.salesTaxPercentage || 0; // Usar o ICMS global das vendas
    
    const platformFeePercentage = saleData.platformFeePercentage || 0;

    const totalValue = quantity * unitPrice;
    const discountValue = totalValue * (discountPercentage / 100);
    
    const totalWithDiscount = totalValue - discountValue;
    
    const ipiValue = (unitCost * quantity) * (ipiPercent / 100);
    const icmsValue = totalWithDiscount * (icmsPercent / 100);
    
    const platformFee = totalWithDiscount * (platformFeePercentage / 100) + saleData.fixedFee; // Adiciona a taxa fixa
    
    const receivedValue = totalWithDiscount - platformFee;
    const totalCostOfGoods = unitCost * quantity;
    const profit = receivedValue - totalCostOfGoods - ipiValue - icmsValue;

    return { 
        ...saleData,
        productName: product.name,
        productColor: variation.color,
        productSKU: variation.sku,
        productId: product.id,
        unitPrice: unitPrice,
        cost: unitCost,
        ipiValue: ipiValue,
        icmsValue: icmsValue,
        discountValue: discountValue,
        platformFee: platformFee,
        totalValue, 
        totalWithDiscount, 
        receivedValue,
        profit 
    };
}

// Reseta o formulário e a seleção de produto
function resetSaleForm() {
    const form = document.getElementById('add-sale-form');
    if(form) form.reset();
    
    selectedProduct = null;
    document.getElementById('selected-product-name').textContent = 'Nenhum';
    document.getElementById('product-search-input').value = '';
    document.getElementById('sale-quantity').value = 1;
    document.querySelector('#add-sale-form button[type="submit"]').disabled = true;
    document.getElementById('clear-selected-product-btn').classList.add('hidden');

}

// Salva uma nova venda
async function saveSale(e) {
    e.preventDefault();
    
    if (!selectedProduct || !selectedProduct.product || !selectedProduct.variation) {
        showToast('Por favor, selecione uma variação de produto.', 'error');
        return;
    }
    const { product, variation } = selectedProduct;

    const platformSelect = document.getElementById('sale-platform');
    const selectedPlatformName = platformSelect.value;
    const platforms = appState.userSettings.platforms || [];
    const selectedPlatform = platforms.find(p => p.name === selectedPlatformName);

    if (!selectedPlatform) {
        showToast('Por favor, selecione uma plataforma de venda válida.', 'error');
        return;
    }

    const saleData = {
        quantity: parseInt(document.getElementById('sale-quantity').value, 10),
        discountPercentage: parseFloat(document.getElementById('sale-discount-percentage').value) || 0,
        fixedFee: parseFloat(document.getElementById('sale-fixed-fee').value) || 0,
        platform: selectedPlatformName,
        platformFeePercentage: selectedPlatform.fee,
        lastUpdate: serverTimestamp(),
        createdAt: serverTimestamp()
    };
    
    if (isNaN(saleData.quantity) || saleData.quantity <= 0) {
        showToast('Por favor, insira uma quantidade válida.', 'error');
        return;
    }

    const calculatedData = calculateSaleTotals(saleData, product, variation);

    try {
        const productRef = doc(db, 'users', appState.currentUserId, 'products', product.id);
        
        await runTransaction(db, async (transaction) => {
            const productDoc = await transaction.get(productRef);
            if (!productDoc.exists()) {
                throw "Produto não encontrado no estoque.";
            }

            const currentProductData = productDoc.data();
            const updatedVariations = currentProductData.variations.map(v => {
                if (v.color === variation.color) {
                    const newStock = (v.stock || 0) - saleData.quantity;
                    if (newStock < 0) {
                        throw `Estoque insuficiente para ${product.name} - ${variation.color}.`;
                    }
                    return { ...v, stock: newStock };
                }
                return v;
            });
            
            const newTotalStock = updatedVariations.reduce((sum, v) => sum + (v.stock || 0), 0);
            
            transaction.update(productRef, { variations: updatedVariations, stock: newTotalStock });
            
            const salesCollection = collection(db, 'users', appState.currentUserId, 'sales');
            const newSaleRef = doc(salesCollection);
            transaction.set(newSaleRef, calculatedData);
        });

        showToast('Venda registada e estoque atualizado!', 'success');
        resetSaleForm();
    } catch (error) {
        console.error("Erro ao salvar venda: ", error);
        showToast(`Erro ao salvar a venda: ${error}`, 'error');
    }
}


// Deleta uma venda
function deleteSale(saleId) {
    const confirmBtn = document.getElementById('confirm-action-btn');
    document.getElementById('confirmation-message').textContent = 'Tem a certeza que quer eliminar esta venda? O estoque do produto será restaurado.';
    confirmBtn.className = 'px-4 py-2 text-white rounded bg-red-600 hover:bg-red-700';
    confirmBtn.textContent = 'Eliminar';
    
    openModal('confirmation-modal');

    confirmBtn.onclick = async () => {
        try {
            const saleRef = doc(db, 'users', appState.currentUserId, 'sales', saleId);

            await runTransaction(db, async (transaction) => {
                const saleDoc = await transaction.get(saleRef);
                if (!saleDoc.exists()) {
                    throw "Venda não encontrada.";
                }

                const saleData = saleDoc.data();
                const productRef = doc(db, 'users', appState.currentUserId, 'products', saleData.productId);
                
                const productDoc = await transaction.get(productRef);
                if (productDoc.exists()) {
                    const currentProductData = productDoc.data();
                    const updatedVariations = currentProductData.variations.map(v => {
                        if (v.color === saleData.productColor) {
                            return { ...v, stock: (v.stock || 0) + saleData.quantity };
                        }
                        return v;
                    });
                    const newTotalStock = updatedVariations.reduce((sum, v) => sum + (v.stock || 0), 0);
                    transaction.update(productRef, { variations: updatedVariations, stock: newTotalStock });
                }
                
                transaction.delete(saleRef);
            });
            
            showToast('Venda eliminada e estoque restaurado!', 'success');
        } catch (error) {
            showToast(`Erro ao eliminar a venda: ${error}`, 'error');
        } finally {
            closeModal();
        }
    };
}

// Abre o modal de edição de venda (funcionalidade a ser expandida)
async function openEditSaleModal(saleId) {
    showToast("A funcionalidade de edição de vendas será implementada em breve.", "info");
}


// Renderiza o Resumo Financeiro
function renderSummary(salesData) {
    const sales = salesData || [];
    const summary = sales.reduce((acc, sale) => {
        acc.revenue += sale.totalValue || 0;
        acc.profit += sale.profit || 0;
        acc.costs += (sale.cost * (sale.quantity || 1)) + (sale.ipiValue || 0) + (sale.icmsValue || 0);
        return acc;
    }, { revenue: 0, profit: 0, costs: 0 });

    document.getElementById('summary-revenue').textContent = formatCurrency(summary.revenue);
    document.getElementById('summary-profit').textContent = formatCurrency(summary.profit);
    document.getElementById('summary-costs').textContent = formatCurrency(summary.costs);
    document.getElementById('summary-sales-count').textContent = sales.length;
}

// Aplica o filtro de data selecionado e renderiza novamente a tabela
export function applySalesFilter() {
    const sales = appState.allSales || [];
    let filteredSales = [];
    const now = new Date();
    
    // Zera a hora para comparações de dia inteiro
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

    switch (currentSalesFilter) {
        case 'today':
            filteredSales = sales.filter(sale => {
                const saleDate = sale.createdAt?.toDate();
                return saleDate >= startOfToday && saleDate < endOfToday;
            });
            break;
        
        case 'this_month':
            filteredSales = sales.filter(sale => {
                const saleDate = sale.createdAt?.toDate();
                return saleDate && saleDate.getMonth() === now.getMonth() && saleDate.getFullYear() === now.getFullYear();
            });
            break;
        
        case 'last_month':
            const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const startOfLastMonth = new Date(lastMonth.getFullYear(), lastMonth.getMonth(), 1);
            const endOfLastMonth = new Date(lastMonth.getFullYear(), lastMonth.getMonth() + 1, 1);
            
            filteredSales = sales.filter(sale => {
                const saleDate = sale.createdAt?.toDate();
                return saleDate >= startOfLastMonth && saleDate < endOfLastMonth;
            });
            break;
        
        case 'this_year':
             filteredSales = sales.filter(sale => {
                const saleDate = sale.createdAt?.toDate();
                return saleDate && saleDate.getFullYear() === now.getFullYear();
            });
            break;
        
        default: // 'all'
            filteredSales = sales;
            break;
    }

    renderVendas(filteredSales); // Renderiza a tabela com os dados filtrados
}


// Lida com a busca e seleção de produtos
function initProductSearch() {
    const searchInput = document.getElementById('product-search-input');
    const resultsContainer = document.getElementById('product-search-results');
    const selectedNameEl = document.getElementById('selected-product-name');
    const submitBtn = document.querySelector('#add-sale-form button[type="submit"]');
    
    searchInput.addEventListener('input', () => {
        const products = appState.allProducts || [];
        const query = searchInput.value.toLowerCase();
        resultsContainer.innerHTML = '';
        resultsContainer.classList.add('hidden');

        if (query.length < 1) {
             selectedProduct = null;
             submitBtn.disabled = true;
             selectedNameEl.textContent = 'Nenhum';
            return;
        }

        const filteredProducts = products.filter(p => p.name.toLowerCase().includes(query));
        
        if (filteredProducts.length > 0) {
            filteredProducts.forEach(product => {
                const hasVariations = product.variations && product.variations.length > 0;
                if (hasVariations) {
                    const groupContainer = document.createElement('div');
                    groupContainer.className = 'border-b border-gray-700 last:border-b-0';

                    const groupHeader = document.createElement('div');
                    groupHeader.className = 'p-2 font-bold text-white bg-gray-700/50 flex justify-between items-center cursor-pointer';
                    groupHeader.innerHTML = `<span>${product.name}</span> <i class="fas fa-chevron-down text-xs"></i>`;
                    
                    const variationsContainer = document.createElement('div');
                    variationsContainer.className = 'pl-4 py-1';
                    
                    product.variations.forEach(variation => {
                        const item = document.createElement('div');
                        item.className = 'p-2 hover:bg-indigo-500/50 rounded-md cursor-pointer flex items-center gap-3';
                        item.dataset.productId = product.id;
                        item.dataset.variationColor = variation.color;
                        item.innerHTML = `
                            <img src="${variation.imageUrl || 'https://placehold.co/40x40/374151/9ca3af?text=?'}" class="w-8 h-8 object-cover rounded-md flex-shrink-0">
                            <span class="text-sm">${variation.color} (${variation.stock})</span>
                        `;
                        variationsContainer.appendChild(item);
                    });
                    
                    groupHeader.addEventListener('click', () => {
                        variationsContainer.classList.toggle('hidden');
                        groupHeader.querySelector('i').classList.toggle('fa-chevron-down');
                        groupHeader.querySelector('i').classList.toggle('fa-chevron-up');
                    });

                    groupContainer.appendChild(groupHeader);
                    groupContainer.appendChild(variationsContainer);
                    resultsContainer.appendChild(groupContainer);
                }
            });
            if(resultsContainer.children.length > 0) resultsContainer.classList.remove('hidden');
        } 
        
        if (resultsContainer.children.length === 0) {
             resultsContainer.innerHTML = '<div class="p-2 text-center text-gray-500">Nenhum produto encontrado.</div>';
             resultsContainer.classList.remove('hidden');
        }
    });

    resultsContainer.addEventListener('click', (e) => {
        const target = e.target.closest('[data-product-id]');
        if (target) {
            const productId = target.dataset.productId;
            const variationColor = target.dataset.variationColor;
            
            const product = appState.allProducts.find(p => p.id === productId);
            const variation = product.variations.find(v => v.color === variationColor);

            if (product && variation) {
                selectedProduct = { product, variation };
                selectedNameEl.textContent = `${product.name} - ${variation.color}`;
                searchInput.value = '';
                resultsContainer.classList.add('hidden');
                submitBtn.disabled = false;
                document.getElementById('clear-selected-product-btn').classList.remove('hidden');
            }
        }
    });

    document.addEventListener('click', (e) => {
        if (!searchInput.contains(e.target) && !resultsContainer.contains(e.target)) {
            resultsContainer.classList.add('hidden');
        }
    });
}


// Renderiza a tabela de vendas e atualiza dropdowns
export function renderVendas(salesData) {
    const tableBody = document.getElementById('sales-table-body');
    const taxInfo = document.getElementById('tax-info-text');
    if (!tableBody) return;
    
    const sales = salesData || [];
    renderSummary(sales);
    
    const taxPercentage = appState.userSettings.salesTaxPercentage || 0;
    if (taxInfo) taxInfo.textContent = `ICMS de ${taxPercentage}% é automático.`;
    
    populatePlatformsDropdown();

    tableBody.innerHTML = ''; 

    if (sales.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="11" class="text-center p-4 text-gray-500">Nenhuma venda encontrada para o período selecionado.</td></tr>`;
        return;
    }

    sales.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    sales.forEach(sale => {
        const tr = document.createElement('tr');
        tr.className = 'border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50';
        
        const quantity = sale.quantity || 1;
        const totalCost = (sale.cost || 0) * quantity;
        const totalIpi = (sale.ipiValue || 0);
        const totalIcms = (sale.icmsValue || 0);
        const totalDiscount = (sale.discountValue || 0);
        const platformFee = (sale.platformFee || 0);
        const receivedValue = (sale.receivedValue || 0);
        const profit = (sale.profit || 0);
        const productNameDisplay = `${sale.productName || 'Produto desconhecido'} - ${sale.productColor || 'Cor desconhecida'}`;

        tr.innerHTML = `
            <td class="p-3 font-medium">${productNameDisplay}<span class="text-xs text-gray-400"> (${sale.platform})</span></td>
            <td class="p-3 text-center">${quantity}</td>
            <td class="p-3 text-right">${formatCurrency(sale.totalValue)}</td>
            <td class="p-3 text-right text-red-500 dark:text-red-400">${formatCurrency(totalCost)}</td>
            <td class="p-3 text-right text-red-500 dark:text-red-400">${formatCurrency(totalIpi)}</td>
            <td class="p-3 text-right text-red-500 dark:text-red-400">${formatCurrency(totalIcms)}</td>
            <td class="p-3 text-right text-red-500 dark:text-red-400">${formatCurrency(totalDiscount)}</td>
            <td class="p-3 text-right text-red-500 dark:text-red-400">${formatCurrency(platformFee)}</td>
            <td class="p-3 text-right font-semibold">${formatCurrency(receivedValue)}</td>
            <td class="p-3 text-right font-bold text-green-500 dark:text-green-400">${formatCurrency(profit)}</td>
            <td class="p-3 text-center">
                 <button data-action="edit" data-id="${sale.id}" class="text-blue-400 hover:text-blue-600 p-1"><i class="fas fa-pencil-alt"></i></button>
                <button data-action="delete" data-id="${sale.id}" class="text-red-400 hover:text-red-600 p-1 ml-2"><i class="fas fa-trash"></i></button>
            </td>
        `;
        
        tr.querySelector('button[data-action="edit"]').addEventListener('click', () => openEditSaleModal(sale.id));
        tr.querySelector('button[data-action="delete"]').addEventListener('click', () => deleteSale(sale.id));
        tableBody.appendChild(tr);
    });
}

// Abre o modal de configurações e renderiza as plataformas
function openSalesSettingsModal() {
    // PREENCHE OS CAMPOS
    document.getElementById('sales-tax-percentage').value = appState.userSettings.salesTaxPercentage || '';
    document.getElementById('sales-ipi-percentage').value = appState.userSettings.salesIpiPercentage || '';
    document.getElementById('sales-fixed-fee').value = appState.userSettings.salesFixedFee || '';
    renderPlatformsList();
    openModal('sales-settings-modal');
}

// Salva as configurações de vendas (imposto e plataformas)
async function saveSalesSettings(e) {
    e.preventDefault();
    const data = {
        salesTaxPercentage: parseFloat(document.getElementById('sales-tax-percentage').value) || 0,
        // NOVOS CAMPOS SALVOS NAS CONFIGURAÇÕES
        salesIpiPercentage: parseFloat(document.getElementById('sales-ipi-percentage').value) || 0,
        salesFixedFee: parseFloat(document.getElementById('sales-fixed-fee').value) || 0,
    };

    try {
        const settingsRef = doc(db, 'users', appState.currentUserId, 'settings', 'user_settings');
        await setDoc(settingsRef, data, { merge: true });
        showToast('Configurações salvas com sucesso!');
        closeModal();
    } catch (error) {
        showToast('Erro ao salvar as configurações.', 'error');
    }
}

// Renderiza a lista de plataformas no modal de configurações
function renderPlatformsList() {
    const container = document.getElementById('platforms-container');
    container.innerHTML = '';
    const platforms = appState.userSettings.platforms || [];

    if (platforms.length > 0) {
        platforms.forEach(platform => {
            const div = document.createElement('div');
            div.className = 'flex justify-between items-center bg-gray-100 dark:bg-gray-700 p-2 rounded';
            div.innerHTML = `
                <span>${platform.name} (${platform.fee}%)</span>
                <button data-name="${platform.name}" class="text-red-500 hover:text-red-700"><i class="fas fa-trash-alt"></i></button>
            `;
            div.querySelector('button').addEventListener('click', () => removePlatform(platform.name));
            container.appendChild(div);
        });
    } else {
        container.innerHTML = `<p class="text-sm text-gray-500">Nenhuma plataforma registada.</p>`;
    }
}

// Adiciona uma nova plataforma
async function addPlatform() {
    const nameInput = document.getElementById('new-platform-name');
    const feeInput = document.getElementById('new-platform-fee');
    const name = nameInput.value.trim();
    const fee = parseFloat(feeInput.value);

    if (!name || isNaN(fee)) {
        showToast('Por favor, preencha o nome e a taxa da plataforma.', 'error');
        return;
    }

    const currentPlatforms = appState.userSettings.platforms || [];
    if (currentPlatforms.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        showToast('Esta plataforma já existe.', 'error');
        return;
    }

    const updatedPlatforms = [...currentPlatforms, { name, fee }];
    
    try {
        const settingsRef = doc(db, 'users', appState.currentUserId, 'settings', 'user_settings');
        await setDoc(settingsRef, { platforms: updatedPlatforms }, { merge: true });
        showToast('Plataforma adicionada!');
        nameInput.value = '';
        feeInput.value = '';
    } catch (error) {
        showToast('Erro ao adicionar plataforma.', 'error');
    }
}

// Remove uma plataforma
async function removePlatform(platformName) {
    const currentPlatforms = appState.userSettings.platforms || [];
    const updatedPlatforms = currentPlatforms.filter(p => p.name !== platformName);

    try {
        const settingsRef = doc(db, 'users', appState.currentUserId, 'settings', 'user_settings');
        await setDoc(settingsRef, { platforms: updatedPlatforms }, { merge: true });
        showToast('Plataforma removida!');
    } catch (error) {
        showToast('Erro ao remover plataforma.', 'error');
    }
}

// Popula o dropdown de plataformas no formulário de venda
function populatePlatformsDropdown() {
    const select = document.getElementById('sale-platform');
    if (!select) return;
    
    const currentVal = select.value;
    select.innerHTML = '<option value="">Selecione a Plataforma</option>';
    const platforms = appState.userSettings.platforms || [];

    platforms.forEach(p => {
        const option = document.createElement('option');
        option.value = p.name;
        option.textContent = `${p.name} (${p.fee}%)`;
        select.appendChild(option);
    });
    select.value = currentVal;
}

// Inicializa os event listeners dos filtros de data
function initSalesFilters() {
    const filterBtn = document.getElementById('sales-filter-btn');
    const dropdown = document.getElementById('sales-filter-dropdown');
    const options = document.querySelectorAll('.sales-filter-option');
    const filterLabel = document.getElementById('sales-filter-label');

    if (!filterBtn || !dropdown || !options.length) return;

    filterBtn.addEventListener('click', () => {
        dropdown.classList.toggle('hidden');
    });

    options.forEach(option => {
        option.addEventListener('click', (e) => {
            e.preventDefault();
            currentSalesFilter = e.target.dataset.period;
            filterLabel.textContent = e.target.textContent;
            applySalesFilter(); // Aplica o filtro imediatamente
            dropdown.classList.add('hidden');
        });
    });

    // Ocultar dropdown ao clicar fora
    document.addEventListener('click', (e) => {
        if (!filterBtn.contains(e.target) && !dropdown.contains(e.target)) {
            dropdown.classList.add('hidden');
        }
    });
}

// Inicializa o módulo de vendas
export function initVendas() {
    document.getElementById('add-sale-form').addEventListener('submit', saveSale);
    document.getElementById('sales-settings-btn').addEventListener('click', openSalesSettingsModal);
    document.getElementById('sales-settings-form').addEventListener('submit', saveSalesSettings);
    document.getElementById('add-platform-btn').addEventListener('click', addPlatform);
    document.getElementById('clear-selected-product-btn').addEventListener('click', resetSaleForm);
    
    initSalesFilters(); // Adiciona a inicialização dos filtros
    initProductSearch();
    resetSaleForm(); // Garante que o botão de submissão comece desativado
}
