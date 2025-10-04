import { db } from '../config/firebase.js';
import { collection, addDoc, doc, deleteDoc, setDoc, serverTimestamp, writeBatch, getDocs } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showToast, openModal, closeModal } from '../utils/ui.js';
import { state as appState } from '../services/store.js';
import { formatCurrency } from '../utils/formatters.js';

let currentProductId = null;
let currentVariations = []; // Armazena temporariamente as variações do produto em edição
let productsToImport = []; // Armazena produtos do ficheiro temporariamente

// --- FUNÇÕES DE CÁLCULO DE PREÇO ---

function calculateProductValues() {
    const costPrice = parseFloat(document.getElementById('product-cost-price').value) || 0;
    const margin = parseFloat(document.getElementById('product-margin').value) || 0;
    const ipiPercent = appState.userSettings.ipiPercentage || 0;
    const icmsPercent = appState.userSettings.icmsPercentage || 0;

    const ipiValue = costPrice * (ipiPercent / 100);
    const costWithIpi = costPrice + ipiValue;
    const icmsValue = costWithIpi * (icmsPercent / 100);

    const finalCost = costWithIpi + icmsValue;
    const salePrice = finalCost * (1 + (margin / 100));
    
    document.getElementById('ipi-percent-display').textContent = ipiPercent.toFixed(2);
    document.getElementById('icms-percent-display').textContent = icmsPercent.toFixed(2);
    document.getElementById('product-sale-price').value = salePrice.toFixed(2);

    return { costPrice, margin, ipiPercent, icmsPercent, salePrice };
}

function calculateSalePriceFromMargin() {
    calculateProductValues();
}

function calculateMarginFromSalePrice() {
    const salePrice = parseFloat(document.getElementById('product-sale-price').value) || 0;
    const costPrice = parseFloat(document.getElementById('product-cost-price').value) || 0;
    const ipiPercent = appState.userSettings.ipiPercentage || 0;
    const icmsPercent = appState.userSettings.icmsPercentage || 0;

    const ipiValue = costPrice * (ipiPercent / 100);
    const costWithIpi = costPrice + ipiValue;
    const icmsValue = costWithIpi * (icmsPercent / 100);
    const finalCost = costWithIpi + icmsValue;

    if (finalCost > 0 && salePrice > 0) {
        const margin = ((salePrice / finalCost) - 1) * 100;
        document.getElementById('product-margin').value = margin.toFixed(2);
    } else {
        document.getElementById('product-margin').value = '0.00';
    }
}

// --- GESTÃO DO FORMULÁRIO PRINCIPAL ---

function resetProductForm() {
    document.getElementById('product-form').reset();
    currentProductId = null;
    currentVariations = [];
    document.getElementById('product-form-title').textContent = 'Adicionar Novo Produto';
    document.getElementById('save-product-btn').innerHTML = 'Adicionar ao Estoque';
    document.getElementById('cancel-edit-btn').classList.add('hidden');
    updateTotalStockDisplay();
    calculateProductValues();
}

function populateProductFormForEdit(product) {
    currentProductId = product.id;
    currentVariations = product.variations || [];
    
    document.getElementById('product-name').value = product.name;
    document.getElementById('product-cost-price').value = product.costPrice || 0;
    document.getElementById('product-margin').value = product.margin || 0;
    document.getElementById('product-supplier').value = product.supplier || '';
    
    calculateSalePriceFromMargin();
    updateTotalStockDisplay();

    document.getElementById('product-form-title').textContent = 'Editar Produto';
    document.getElementById('save-product-btn').innerHTML = 'Salvar Alterações';
    document.getElementById('cancel-edit-btn').classList.remove('hidden');
    
    document.querySelector('#produtos aside')?.scrollTo(0, 0);
}


// --- GESTÃO DAS VARIAÇÕES (MODAL) ---

function openVariationsModal() {
    renderVariationsListInModal();
    openModal('variations-modal');
}

function addVariation(e) {
    e.preventDefault();
    const color = document.getElementById('variation-color').value.trim();
    const sku = document.getElementById('variation-sku').value.trim();
    const imageUrl = document.getElementById('variation-image-url').value.trim();
    const stock = parseInt(document.getElementById('variation-stock').value, 10);
    const editingIndex = document.getElementById('editing-variation-index').value;

    if (!color || isNaN(stock)) {
        showToast('Cor e Estoque são obrigatórios.', 'error');
        return;
    }

    const newVariation = { color, sku, imageUrl, stock };

    if (editingIndex !== '') {
        currentVariations[editingIndex] = newVariation;
    } else {
        currentVariations.push(newVariation);
    }
    
    renderVariationsListInModal();

    document.getElementById('variation-form').reset();
    document.getElementById('editing-variation-index').value = '';
    const addButton = document.getElementById('add-variation-btn');
    addButton.textContent = 'Adicionar';
    addButton.classList.replace('bg-blue-500', 'bg-green-500');
    addButton.classList.replace('hover:bg-blue-600', 'hover:bg-green-600');
    document.getElementById('variation-color').focus();
}


function renderVariationsListInModal() {
    const listContainer = document.getElementById('variations-list');
    listContainer.innerHTML = '';

    if (currentVariations.length === 0) {
        listContainer.innerHTML = '<p class="text-gray-500">Nenhuma variação adicionada.</p>';
        return;
    }

    currentVariations.forEach((v, index) => {
        const item = document.createElement('div');
        item.className = 'flex justify-between items-center bg-gray-100 dark:bg-gray-700 p-2 rounded';
        item.innerHTML = `
            <div>
                <p class="text-white">Cor: <strong >${v.color}</strong></p>
                <p class="text-sm text-gray-400">SKU: ${v.sku || 'N/A'} | Estoque: ${v.stock}</p>
            </div>
            <div class="flex items-center gap-3">
                <button data-index="${index}" class="text-blue-400 hover:text-blue-300 edit-variation-btn"><i class="fas fa-pencil-alt"></i></button>
                <button data-index="${index}" class="text-red-500 hover:text-red-700 remove-variation-btn"><i class="fas fa-trash-alt"></i></button>
            </div>
        `;
        listContainer.appendChild(item);
    });

    document.querySelectorAll('.remove-variation-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const index = e.currentTarget.dataset.index;
            removeVariation(index);
        });
    });
    
    document.querySelectorAll('.edit-variation-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const index = parseInt(e.currentTarget.dataset.index);
            handleEditVariation(index);
        });
    });
}

function handleEditVariation(index) {
    const variation = currentVariations[index];
    document.getElementById('variation-color').value = variation.color;
    document.getElementById('variation-sku').value = variation.sku === '-' ? '' : variation.sku;
    document.getElementById('variation-image-url').value = variation.imageUrl;
    document.getElementById('variation-stock').value = variation.stock;
    document.getElementById('editing-variation-index').value = index;
    
    const addButton = document.getElementById('add-variation-btn');
    addButton.textContent = 'Atualizar';
    addButton.classList.replace('bg-green-500', 'bg-blue-500');
    addButton.classList.replace('hover:bg-green-600', 'hover:bg-blue-600');
}

function removeVariation(index) {
    currentVariations.splice(index, 1);
    renderVariationsListInModal();
}

function concludeVariations() {
    updateTotalStockDisplay();
    closeModal('variations-modal');
}

function updateTotalStockDisplay() {
    const totalStock = currentVariations.reduce((sum, v) => sum + (v.stock || 0), 0);
    document.getElementById('product-stock-display').value = `Estoque Total: ${totalStock}`;
}


// --- OPERAÇÕES CRUD (SALVAR, ELIMINAR, IMPORTAR) ---

async function saveProduct(e) {
    e.preventDefault();
    const { salePrice, margin, ipiPercent, icmsPercent, costPrice } = calculateProductValues();
    const totalStock = currentVariations.reduce((sum, v) => sum + (v.stock || 0), 0);

    const productData = {
        name: document.getElementById('product-name').value,
        supplier: document.getElementById('product-supplier').value, // Agora salva o ID do fornecedor
        costPrice,
        margin,
        ipiPercentage: ipiPercent,
        icmsPercentage: icmsPercent,
        salePrice,
        stock: totalStock,
        variations: currentVariations,
        lastUpdate: serverTimestamp()
    };

    if (!productData.name) {
        showToast('O nome do produto é obrigatório.', 'error');
        return;
    }

    try {
        if (currentProductId) {
            const productRef = doc(db, 'users', appState.currentUserId, 'products', currentProductId);
            await setDoc(productRef, productData, { merge: true });
            showToast('Produto atualizado com sucesso!');
        } else {
            productData.createdAt = serverTimestamp();
            const productsCollection = collection(db, 'users', appState.currentUserId, 'products');
            await addDoc(productsCollection, productData);
            showToast('Produto adicionado ao estoque!');
        }
        resetProductForm();
    } catch (error) {
        showToast('Erro ao salvar o produto.', 'error');
    }
}

async function deleteProduct(productId) {
    openModal('confirmation-modal');
    document.getElementById('confirmation-message').textContent = 'Tem a certeza que quer eliminar este produto e todas as suas variações?';
    document.getElementById('confirm-action-btn').onclick = async () => {
        try {
            await deleteDoc(doc(db, 'users', appState.currentUserId, 'products', productId));
            showToast('Produto eliminado com sucesso.');
            if (currentProductId === productId) {
                resetProductForm();
            }
        } catch (error) {
            showToast('Erro ao eliminar o produto.', 'error');
        } finally {
            closeModal();
        }
    };
}

// --- GESTÃO DE FORNECEDORES (MODAL) ---

function openSuppliersModal() {
    openModal('suppliers-modal');
}

async function addSupplier(e) {
    e.preventDefault();
    const nameInput = document.getElementById('new-supplier-name');
    const name = nameInput.value.trim();
    if (!name) return;

    try {
        const suppliersCollection = collection(db, 'users', appState.currentUserId, 'suppliers');
        await addDoc(suppliersCollection, { name });
        showToast('Fornecedor adicionado com sucesso!', 'success');
        nameInput.value = '';
    } catch (error) {
        showToast('Erro ao adicionar fornecedor.', 'error');
    }
}

function deleteSupplier(supplierId) {
    const supplier = (appState.allSuppliers || []).find(s => s.id === supplierId);
    if (!supplier) return;

    const isSupplierInUse = (appState.allProducts || []).some(p => p.supplier === supplierId);
    
    let message = `Tem a certeza que quer eliminar o fornecedor "${supplier.name}"?`;
    if (isSupplierInUse) {
        message += ' Ele está associado a um ou mais produtos e será desassociado deles.'
    }

    openModal('confirmation-modal');
    document.getElementById('confirmation-message').textContent = message;

    const confirmBtn = document.getElementById('confirm-action-btn');
    confirmBtn.onclick = async () => {
        try {
            // Se o fornecedor estiver em uso, remove a associação dos produtos
            if (isSupplierInUse) {
                 const batch = writeBatch(db);
                 const productsToUpdate = appState.allProducts.filter(p => p.supplier === supplierId);
                 productsToUpdate.forEach(p => {
                    const productRef = doc(db, 'users', appState.currentUserId, 'products', p.id);
                    batch.update(productRef, { supplier: '' });
                 });
                 await batch.commit();
            }

            // Apaga o fornecedor
            await deleteDoc(doc(db, 'users', appState.currentUserId, 'suppliers', supplierId));
            
            showToast('Fornecedor removido com sucesso.');
        } catch (error) {
            showToast('Erro ao remover fornecedor.', 'error');
            console.error("Erro ao remover fornecedor:", error);
        } finally {
            closeModal();
        }
    };
}


function renderSuppliersList(suppliers) {
    const listEl = document.getElementById('suppliers-list');
    listEl.innerHTML = '';
    if (suppliers.length === 0) {
        listEl.innerHTML = '<p class="text-gray-500">Nenhum fornecedor adicionado.</p>';
        return;
    }
    suppliers.forEach(s => {
        const item = document.createElement('div');
        item.className = 'flex justify-between items-center bg-gray-700 p-2 rounded';
        item.innerHTML = `<span>${s.name}</span><button data-id="${s.id}" class="remove-supplier-btn text-red-500 hover:text-red-700"><i class="fas fa-trash-alt"></i></button>`;
        listEl.appendChild(item);
    });
    document.querySelectorAll('.remove-supplier-btn').forEach(btn => {
        btn.addEventListener('click', (e) => deleteSupplier(e.currentTarget.dataset.id));
    });
}

function populateSuppliersDropdown(suppliers) {
    const select = document.getElementById('product-supplier');
    const currentVal = select.value;
    select.innerHTML = '<option value="">Selecione...</option>';
    suppliers.forEach(s => {
        const option = document.createElement('option');
        option.value = s.id; // Salva o ID do fornecedor
        option.textContent = s.name;
        select.appendChild(option);
    });
    select.value = currentVal;
}


// --- CONFIGURAÇÕES E IMPORTAÇÃO ---

function openTaxSettingsModal() {
    document.getElementById('setting-ipi-percentage').value = appState.userSettings.ipiPercentage || '';
    document.getElementById('setting-icms-percentage').value = appState.userSettings.icmsPercentage || '';
    openModal('product-tax-settings-modal');
}

async function saveTaxSettings(e) {
    e.preventDefault();
    const data = {
        ipiPercentage: parseFloat(document.getElementById('setting-ipi-percentage').value) || 0,
        icmsPercentage: parseFloat(document.getElementById('setting-icms-percentage').value) || 0,
    };
    try {
        const settingsRef = doc(db, 'users', appState.currentUserId, 'settings', 'user_settings');
        await setDoc(settingsRef, data, { merge: true });
        showToast('Impostos padrão salvos!');
        calculateProductValues();
        closeModal();
    } catch (error) {
        showToast('Erro ao salvar as configurações.', 'error');
    }
}

function handleFileImport(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const parsedProducts = JSON.parse(e.target.result);
            if (!Array.isArray(parsedProducts)) {
                showToast('O ficheiro JSON deve ser um array.', 'error');
                return;
            }
            productsToImport = parsedProducts;
            
            const messageEl = document.getElementById('import-confirmation-message');
            messageEl.textContent = `Ficheiro com ${productsToImport.length} produtos pronto. Como deseja importar?`;
            openModal('import-confirmation-modal');

        } catch (error) {
            console.error("Erro ao ler o ficheiro:", error);
            showToast('Erro ao processar o ficheiro JSON.', 'error');
        } finally {
            event.target.value = '';
        }
    };
    reader.readAsText(file);
}

async function executeImport(replace = false) {
    if (productsToImport.length === 0) {
        showToast('Nenhum produto para importar.', 'info');
        return;
    }

    const actionText = replace ? 'A substituir' : 'A adicionar';
    showToast(`${actionText} ${productsToImport.length} produtos...`, 'info');
    closeModal('import-confirmation-modal');

    try {
        const batch = writeBatch(db);
        const productsCollectionRef = collection(db, 'users', appState.currentUserId, 'products');

        if (replace) {
            const existingProductsSnapshot = await getDocs(productsCollectionRef);
            existingProductsSnapshot.forEach(doc => {
                batch.delete(doc.ref);
            });
        }
        
        productsToImport.forEach(oldProduct => {
            const mappedVariations = (oldProduct.variations || []).map(v => ({
                color: v.color || 'Padrão',
                sku: v.sku || '-',
                imageUrl: v.imageUrl || '',
                stock: v.stock || 0
            }));

            const stock = mappedVariations.reduce((sum, v) => sum + v.stock, 0);
            const cost = oldProduct.cost || 0;
            const salePrice = oldProduct.salePrice || 0;
            const ipi = oldProduct.ipiPercentage || 0;
            const icms = oldProduct.icmsPercentage || 0;

            const costWithIpi = cost * (1 + ipi / 100);
            const icmsValue = costWithIpi * (icms / 100);
            const finalCost = costWithIpi + icmsValue;
            let margin = 0;
            if (finalCost > 0 && salePrice > 0) {
                margin = ((salePrice / finalCost) - 1) * 100;
            }
            
            const supplierName = oldProduct.supplierId || '';
            const supplier = (appState.allSuppliers || []).find(s => s.name.toLowerCase() === supplierName.toLowerCase());
            const supplierId = supplier ? supplier.id : '';


            const newProduct = {
                name: oldProduct.name || 'Nome Indefinido',
                supplier: supplierId,
                stock: stock,
                salePrice: salePrice,
                costPrice: cost,
                margin: isFinite(margin) ? margin : 0,
                ipiPercentage: ipi,
                icmsPercentage: icms,
                variations: mappedVariations,
                createdAt: serverTimestamp(),
                lastUpdate: serverTimestamp()
            };
            const newDocRef = doc(productsCollectionRef);
            batch.set(newDocRef, newProduct);
        });

        await batch.commit();
        showToast(`Operação concluída com sucesso!`, 'success');

    } catch (error) {
        console.error("Erro durante a importação:", error);
        showToast('Ocorreu um erro durante a importação.', 'error');
    } finally {
        productsToImport = [];
    }
}


// --- RENDERIZAÇÃO DA LISTA DE PRODUTOS ---

export function renderProdutos(productsData) {
    const container = document.getElementById('products-list-container');
    const countEl = document.getElementById('product-count');
    const searchInput = document.getElementById('search-product-input').value.toLowerCase();

    if (!container || !productsData) return;
    const filteredData = productsData.filter(p => p.name.toLowerCase().includes(searchInput));

    countEl.textContent = filteredData.length;
    container.innerHTML = '';
    if (filteredData.length === 0) {
        container.innerHTML = `<div class="text-center p-8 bg-white dark:bg-gray-800 rounded-lg shadow"><p class="text-gray-500">Nenhum produto encontrado.</p></div>`;
        return;
    }

    filteredData.sort((a,b) => a.name.localeCompare(b.name));

    filteredData.forEach(product => {
        const costPrice = product.costPrice || 0;
        const ipi = product.ipiPercentage || 0;
        const icms = product.icmsPercentage || 0;
        const salePrice = product.salePrice || 0;
        
        const costWithIpi = costPrice * (1 + ipi / 100);
        const icmsValue = costWithIpi * (icms / 100);
        const finalCost = costWithIpi + icmsValue;

        const profit = salePrice - finalCost;
        const profitMargin = salePrice > 0 ? (profit / salePrice) * 100 : 0;
        
        const supplier = (appState.allSuppliers || []).find(s => s.id === product.supplier);
        const supplierName = supplier ? supplier.name : (product.supplier || 'N/A');

        const card = document.createElement('div');
        card.className = 'bg-gray-800 p-4 rounded-xl shadow-md border border-gray-700 space-y-3';
        
        card.innerHTML = `
            <div class="flex items-start gap-4">
                <img id="product-image-${product.id}" src="${product.variations?.[0]?.imageUrl || 'https://placehold.co/96x96/374151/9ca3af?text=IMG'}" class="w-24 h-24 object-cover rounded-lg flex-shrink-0" onerror="this.onerror=null;this.src='https://placehold.co/96x96/374151/9ca3af?text=IMG';">
                <div class="flex-grow min-w-0">
                    <h3 class="font-bold text-lg text-gray-100 truncate">${product.name}</h3>
                    <p class="text-sm text-gray-400">Fornecedor: <strong class="text-gray-300">${supplierName}</strong></p>
                    <p class="text-xl font-bold mt-1 ${product.stock > 0 ? 'text-gray-100' : 'text-red-500'}">${product.stock || 0} <span class="text-base font-normal text-gray-400">em estoque</span></p>
                </div>
                <div class="flex flex-col items-center gap-4 text-lg self-stretch">
                    <button data-action="edit" class="text-gray-400 hover:text-blue-400 h-1/2"><i class="fas fa-pencil-alt"></i></button>
                    <button data-action="delete" class="text-gray-400 hover:text-red-400 h-1/2"><i class="fas fa-trash-alt"></i></button>
                </div>
            </div>
            <div class="flex flex-wrap gap-2">
                ${(product.variations || []).map(v => `<span class="variation-tag text-xs bg-gray-700 px-2 py-1 rounded-full cursor-pointer hover:bg-gray-600" data-image-url="${v.imageUrl}" data-target-id="product-image-${product.id}">${v.color} (${v.stock})</span>`).join('')}
            </div>
            <div class="mt-3 pt-3 border-t border-gray-700 flex justify-between items-end">
                <div>
                    <p class="text-sm text-gray-400">Custo (c/ IPI):</p>
                    <p class="font-bold text-lg">${formatCurrency(costWithIpi)}</p>
                    <p class="text-sm text-gray-400 mt-1">Venda:</p>
                    <p class="font-bold text-lg">${formatCurrency(salePrice)}</p>
                </div>
                <div class="text-right">
                    <p class="text-sm text-gray-400">ICMS:</p>
                    <p class="font-semibold text-red-400">${formatCurrency(icmsValue)}</p>
                    <p class="text-sm text-gray-400 mt-1">Lucro Líquido:</p>
                    <p class="font-bold text-lg text-green-400">${formatCurrency(profit)} (${profitMargin.toFixed(1)}%)</p>
                </div>
            </div>
        `;
        
        card.querySelector('button[data-action="edit"]').addEventListener('click', () => populateProductFormForEdit(product));
        card.querySelector('button[data-action="delete"]').addEventListener('click', () => deleteProduct(product.id));
        container.appendChild(card);
    });
}

// --- FUNÇÃO PARA RENDERIZAR FORNECEDORES ---
export function renderSuppliersInProdutos(suppliers) {
    if(!suppliers) return;
    renderSuppliersList(suppliers);
    populateSuppliersDropdown(suppliers);
}

// --- INICIALIZAÇÃO DO MÓDULO ---

export function initProdutos() {
    // Formulário principal
    document.getElementById('product-form').addEventListener('submit', saveProduct);
    document.getElementById('cancel-edit-btn').addEventListener('click', resetProductForm);

    // Botões de topo e modais
    document.getElementById('product-settings-btn').addEventListener('click', openTaxSettingsModal);
    document.getElementById('manage-suppliers-btn').addEventListener('click', openSuppliersModal);
    document.getElementById('search-product-input').addEventListener('input', () => renderProdutos(appState.allProducts));
    
    // Modal de configurações de impostos
    document.getElementById('product-tax-settings-form').addEventListener('submit', saveTaxSettings);
    
    // Modal de fornecedores
    document.getElementById('add-supplier-form').addEventListener('submit', addSupplier);

    // Cálculos dinâmicos de preço/margem
    ['product-cost-price', 'product-margin'].forEach(id => document.getElementById(id).addEventListener('input', calculateSalePriceFromMargin));
    document.getElementById('product-sale-price').addEventListener('input', calculateMarginFromSalePrice);

    // Modal de variações
    document.getElementById('manage-variations-btn').addEventListener('click', openVariationsModal);
    document.getElementById('variation-form').addEventListener('submit', addVariation);
    document.getElementById('conclude-variations-btn').addEventListener('click', concludeVariations);
    
    // Botões de importação
    document.getElementById('import-products-btn').addEventListener('click', () => document.getElementById('import-file-input').click());
    document.getElementById('import-file-input').addEventListener('change', handleFileImport);
    
    // Listeners para o novo modal de importação
    document.getElementById('import-action-add').addEventListener('click', () => executeImport(false));
    document.getElementById('import-action-replace').addEventListener('click', () => executeImport(true));
    document.getElementById('import-action-cancel').addEventListener('click', () => {
        productsToImport = [];
        closeModal('import-confirmation-modal');
    });
    
    // Listener para a troca de imagem da variação
    document.getElementById('products-list-container').addEventListener('click', (e) => {
        if (e.target.classList.contains('variation-tag')) {
            const imageUrl = e.target.dataset.imageUrl;
            const targetId = e.target.dataset.targetId;
            const imgElement = document.getElementById(targetId);

            if (imgElement && imageUrl) {
                imgElement.src = imageUrl;
            }
        }
    });

    // Inicia os valores calculados
    calculateProductValues();
}
