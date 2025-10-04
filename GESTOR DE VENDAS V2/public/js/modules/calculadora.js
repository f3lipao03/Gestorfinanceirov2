import { state as appState } from '../services/store.js';
import { formatCurrency } from '../utils/formatters.js';
import { openModal } from '../utils/ui.js';

let simSettings = {};

function updateSimulation() {
    // 1. Coleta de Inputs
    const salePrice = parseFloat(document.getElementById('simSalePrice').value) || 0;
    const baseCost = parseFloat(document.getElementById('simBaseCost').value) || 0;
    const quantity = parseInt(document.getElementById('simQuantity').value) || 1;
    const discount = parseFloat(document.getElementById('simDiscount').value) || 0;

    // 2. Coleta de Checkboxes
    const includeIPI = document.getElementById('simIncludeIPI').checked;
    const includeICMS = document.getElementById('simIncludeICMS').checked;
    const includePlatformFee = document.getElementById('simIncludePlatformFee').checked;
    const includeFixedFee = document.getElementById('simIncludeFixedFee').checked;

    // 3. Uso e Exibição das Configurações do Usuário
    // Usa as configurações de IMPOSTOS GERAIS de vendas (definidas no modal de engrenagem da aba Vendas)
    simSettings.ipiPercentage = appState.userSettings.salesIpiPercentage || 0;
    simSettings.icmsPercentage = appState.userSettings.salesTaxPercentage || 0; // ICMS Vendas (Global)
    
    // Supondo que você queira usar uma plataforma padrão para simulação.
    const defaultPlatform = (appState.userSettings.platforms || [])[0] || { name: 'Padrão', fee: 0 };
    simSettings.platformFeePercentage = defaultPlatform.fee || 0;
    simSettings.fixedFee = appState.userSettings.salesFixedFee || 0;

    document.getElementById('simIpiPercent').textContent = simSettings.ipiPercentage.toFixed(2);
    document.getElementById('simIcmsPercent').textContent = simSettings.icmsPercentage.toFixed(2);
    document.getElementById('simPlatformPercent').textContent = simSettings.platformFeePercentage.toFixed(2);
    document.getElementById('simFixedFeeValue').textContent = formatCurrency(simSettings.fixedFee);
    
    // --- CÁLCULOS PRINCIPAIS ---
    
    // 4. Receita Bruta e Desconto
    const grossRevenue = salePrice * quantity;
    const discountValue = grossRevenue * (discount / 100);
    const finalSalePrice = grossRevenue - discountValue; // Preço que o cliente paga à plataforma
    
    // 5. Custos (Impostos incluídos no Custo e Venda)
    const totalBaseCost = baseCost * quantity;

    // Custo c/ IPI (IPI incide sobre o Custo Base)
    const ipiPercentValue = simSettings.ipiPercentage / 100;
    const totalIpi = includeIPI ? (totalBaseCost * ipiPercentValue) : 0;
    const costWithIpi = totalBaseCost + totalIpi;

    // ICMS (ICMS incide sobre o Preço de Venda Final)
    const icmsPercentValue = simSettings.icmsPercentage / 100;
    const totalIcms = includeICMS ? (finalSalePrice * icmsPercentValue) : 0;
    
    // Taxa da Plataforma (incide sobre o Preço de Venda Final)
    const platformFeePercentageValue = simSettings.platformFeePercentage / 100;
    const platformFeeValue = includePlatformFee ? (finalSalePrice * platformFeePercentageValue) : 0;
    
    const fixedFeeValue = includeFixedFee ? simSettings.fixedFee : 0;

    // Soma dos Custos
    // totalCost: Custo da Mercadoria (COGS)
    const totalCostOfGoods = totalBaseCost;
    
    // Total de Impostos e Taxas
    const totalTaxes = totalIpi + totalIcms;
    const totalFees = platformFeeValue + fixedFeeValue;
    
    // 6. Resultados
    const totalDeductions = totalCostOfGoods + totalTaxes + totalFees;
    
    const grossProfit = finalSalePrice - totalCostOfGoods; // Lucro antes de impostos e taxas
    const netProfit = finalSalePrice - totalDeductions; // Lucro Líquido Real

    // 7. Renderização dos Resultados
    document.getElementById('simResultRevenue').textContent = formatCurrency(finalSalePrice); // O que a plataforma recebe
    document.getElementById('simResultCost').textContent = formatCurrency(totalCostOfGoods); // Custo da mercadoria
    document.getElementById('simResultGrossProfit').textContent = formatCurrency(grossProfit);
    document.getElementById('simResultTaxes').textContent = formatCurrency(totalTaxes);
    document.getElementById('simResultFees').textContent = formatCurrency(totalFees);
    document.getElementById('simResultNetProfit').textContent = formatCurrency(netProfit);
}

function renderSimProductList() {
    const listEl = document.getElementById('sim-product-list');
    const searchTerm = document.getElementById('simProductSearch').value.toLowerCase();
    const productsToRender = (appState.allProducts || []).filter(p => p.name.toLowerCase().includes(searchTerm));

    listEl.innerHTML = '';
    
    if (productsToRender.length === 0) {
        listEl.innerHTML = `<p class="text-gray-400 text-center p-4">Nenhum produto encontrado.</p>`;
        return;
    }

    productsToRender.forEach(p => {
         const groupContainer = document.createElement('div');
        groupContainer.className = 'bg-gray-100 dark:bg-gray-800/50 p-2 rounded-lg mb-2';
        
        const item = document.createElement('div');
        item.className = 'group-header flex justify-between items-center cursor-pointer p-1 sim-product-item';
        item.dataset.productId = p.id;
        
        item.innerHTML = `
            <span class="font-semibold text-sm">${p.name} (R$ ${p.salePrice.toFixed(2)} / Custo R$ ${p.costPrice.toFixed(2)})</span>
            <i class="fas fa-check-circle text-transparent"></i>
        `;
        
         groupContainer.appendChild(item);
         listEl.appendChild(groupContainer);
    });
    
    // Mostra o botão de limpar se houver texto
    const clearBtn = document.querySelector('.clear-search-btn');
    if (searchTerm) {
        clearBtn.classList.remove('hidden');
    } else {
        clearBtn.classList.add('hidden');
    }
}

function handleSimProductClick(e) {
    const productItem = e.target.closest('.sim-product-item');
    if (!productItem) return;

    document.querySelectorAll('.sim-product-item').forEach(item => {
        item.querySelector('i').classList.add('text-transparent');
    });

    productItem.querySelector('i').classList.remove('text-transparent');

    const productId = productItem.dataset.productId;
    const product = (appState.allProducts || []).find(p => p.id === productId);
    
    if (product) {
        document.getElementById('selected-sim-product-name').textContent = product.name;
        document.getElementById('simSalePrice').value = (product.salePrice || 0).toFixed(2);
        document.getElementById('simBaseCost').value = (product.costPrice || 0).toFixed(2); 
        updateSimulation();
    }
}

function clearSimProductSearch() {
    document.getElementById('simProductSearch').value = '';
    document.getElementById('selected-sim-product-name').textContent = 'Manual';
    document.querySelector('.clear-search-btn').classList.add('hidden');
    renderSimProductList();
}

export function initCalculadora() {
    const simForm = document.getElementById('simulation-form');
    simForm.addEventListener('input', updateSimulation);
    document.getElementById('simProductSearch').addEventListener('input', renderSimProductList);
    document.getElementById('sim-product-list').addEventListener('click', handleSimProductClick);
    document.querySelector('.clear-search-btn').addEventListener('click', clearSimProductSearch);
    document.getElementById('open-sim-settings-btn').addEventListener('click', () => openModal('sales-settings-modal'));

    // Inicializa a exibição e o cálculo
    renderSimProductList();
    updateSimulation();
}
