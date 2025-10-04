import { db } from '../config/firebase.js';
import { doc, collection, addDoc, deleteDoc, updateDoc, serverTimestamp, runTransaction, writeBatch } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showToast, openModal, closeModal } from '../utils/ui.js';
import { formatCurrency } from '../utils/formatters.js';
import { state as appState } from '../services/store.js';

let editingOrderId = null; 

function createPlaceholderImage(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#e5e7eb"; 
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#6b7280"; 
    ctx.font = "bold 14px Inter";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Sem Imagem", width / 2, height / 2);
    return canvas.toDataURL("image/png");
}

async function loadImageAsBase64(url, borderRadius = 8) {
    const backgroundColor = "#f3f4f6";
    const boxSize = 200;

    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            canvas.width = boxSize;
            canvas.height = boxSize;

            ctx.fillStyle = backgroundColor;
            ctx.beginPath();
            ctx.moveTo(borderRadius, 0);
            ctx.lineTo(canvas.width - borderRadius, 0);
            ctx.quadraticCurveTo(canvas.width, 0, canvas.width, borderRadius);
            ctx.lineTo(canvas.width, canvas.height - borderRadius);
            ctx.quadraticCurveTo(canvas.width, canvas.height, canvas.width - borderRadius, canvas.height);
            ctx.lineTo(borderRadius, canvas.height);
            ctx.quadraticCurveTo(0, canvas.height, 0, canvas.height - borderRadius);
            ctx.lineTo(0, borderRadius);
            ctx.quadraticCurveTo(0, 0, borderRadius, 0);
            ctx.closePath();
            ctx.fill();
            
            ctx.save();
            ctx.clip();

            const imgAspectRatio = img.width / img.height;
            const canvasAspectRatio = canvas.width / canvas.height;
            let renderableWidth, renderableHeight, xStart, yStart;

            if (imgAspectRatio > canvasAspectRatio) {
                renderableHeight = canvas.height;
                renderableWidth = img.width * (renderableHeight / img.height);
                xStart = (canvas.width - renderableWidth) / 2;
                yStart = 0;
            } else if (imgAspectRatio < canvasAspectRatio) {
                renderableWidth = canvas.width;
                renderableHeight = img.height * (renderableWidth / img.width);
                xStart = 0;
                yStart = (canvas.height - renderableHeight) / 2;
            } else {
                renderableWidth = canvas.width;
                renderableHeight = canvas.height;
                xStart = 0;
                yStart = 0;
            }
            
            ctx.drawImage(img, xStart, yStart, renderableWidth, renderableHeight);
            
            ctx.restore();

            resolve({
                base64: canvas.toDataURL("image/png"),
                width: boxSize,
                height: boxSize,
                format: 'PNG'
            });
        };
        img.onerror = () => {
            resolve({ base64: createPlaceholderImage(boxSize, boxSize), width: boxSize, height: boxSize, format: 'PNG' });
        };
        img.src = url;
    });
}

export function applyProductFilter() {
    const pdfSupplierSelect = document.getElementById('pdfSupplierSelect');
    const orderProductSearch = document.getElementById('orderProductSearch');
    if (!pdfSupplierSelect || !orderProductSearch) return;

    const supplierId = pdfSupplierSelect.value;
    const searchTerm = orderProductSearch.value.toLowerCase();
    const products = appState.allProducts || [];
    
    if (!supplierId) {
        renderOrderableProductList();
        return;
    }
    
    const filteredProducts = products.filter(p => {
        const matchesSupplier = p.supplier === supplierId;
        const matchesSearch = p.name.toLowerCase().includes(searchTerm);
        return matchesSupplier && matchesSearch;
    });
    renderOrderableProductList(filteredProducts);
}

export function renderPedidos() {
    if (!appState.currentUserId) return;

    const pdfSupplierSelectEl = document.getElementById('pdfSupplierSelect');
    if (pdfSupplierSelectEl) {
        const suppliers = appState.allSuppliers || [];
        const currentVal = pdfSupplierSelectEl.value;
        pdfSupplierSelectEl.innerHTML = '<option value="">Selecione o fornecedor...</option>';

        suppliers.forEach(s => {
            const option = document.createElement('option');
            option.value = s.id;
            option.textContent = s.name;
            pdfSupplierSelectEl.appendChild(option);
        });
        
        if (Array.from(pdfSupplierSelectEl.options).some(opt => opt.value === currentVal)) {
            pdfSupplierSelectEl.value = currentVal;
        }
    }

    renderPastOrders();
    applyProductFilter();
}

function renderOrderableProductList(productsToRender = []) {
    const listEl = document.getElementById('orderable-product-list');
    if(!listEl) return;
    listEl.innerHTML = '';
    
    if (!document.getElementById('pdfSupplierSelect').value) {
        listEl.innerHTML = `<p class="text-gray-400 text-center p-4">Selecione um fornecedor para ver os produtos.</p>`;
        return;
    }

    if (productsToRender.length === 0) {
        listEl.innerHTML = `<p class="text-gray-400 text-center p-4">Nenhum produto encontrado para este fornecedor.</p>`;
        return;
    }

    const groupedByName = productsToRender.reduce((acc, product) => {
        const productName = product.name;
        if (!acc[productName]) {
            acc[productName] = {
                variations: [],
                mainImage: (product.variations && product.variations.length > 0 && product.variations[0].imageUrl) ? product.variations[0].imageUrl : ''
            };
        }
        
        if (Array.isArray(product.variations)) {
            product.variations.forEach(v => {
                acc[productName].variations.push({ ...v, productId: product.id, productName: product.name });
            });
        }
        return acc;
    }, {});

    Object.entries(groupedByName).forEach(([productName, group]) => {
        const groupContainer = document.createElement('div');
        groupContainer.className = 'bg-gray-800/80 p-3 rounded-xl shadow-sm';

        const groupHeader = document.createElement('div');
        groupHeader.className = 'group-header flex justify-between items-center cursor-pointer gap-3';
        groupHeader.innerHTML = `
            <img src="${group.mainImage || 'https://placehold.co/80x80/374151/9ca3af?text=IMG'}" onerror="this.onerror=null;this.src='https://placehold.co/80x80/374151/9ca3af?text=IMG';" alt="${productName}" class="w-16 h-16 object-cover rounded-lg flex-shrink-0">
            <div class="flex-grow">
                <span class="font-bold text-gray-200">${productName}</span>
                <p class="text-sm text-gray-400">${group.variations.length} cores</p>
            </div>
            <i class="fas fa-chevron-down group-header-icon text-xl text-gray-400"></i>
        `;

        const variationsContainer = document.createElement('div');
        variationsContainer.className = 'variations-container mt-2 pt-2 border-t border-gray-700 space-y-2 pl-4';

        group.variations.forEach(v => {
            const listItem = document.createElement('div');
            listItem.className = "flex items-center bg-gray-700 p-2 rounded-lg hover:bg-gray-600 transition-colors duration-200 cursor-pointer product-order-item";
            listItem.dataset.productId = v.productId;
            listItem.dataset.sku = v.sku;

            listItem.innerHTML = `
                <img src="${v.imageUrl || 'https://placehold.co/48x48/374151/9ca3af?text=?'}" onerror="this.onerror=null;this.src='https://placehold.co/48x48/374151/9ca3af?text=?';" alt="${productName} - ${v.color}" class="w-12 h-12 object-cover rounded-md">
                <div class="flex-grow ml-3">
                    <p class="text-sm text-indigo-400">${v.color || 'Cor Única'}</p>
                </div>
                <div class="text-right interactive-area">
                    <i class="fas fa-plus-circle text-gray-400 text-xl"></i>
                </div>
            `;
            variationsContainer.appendChild(listItem);
        });
        
        groupHeader.addEventListener('click', () => {
            groupHeader.classList.toggle('open');
        });
        
        groupContainer.appendChild(groupHeader);
        groupContainer.appendChild(variationsContainer);
        listEl.appendChild(groupContainer);
    });
}

function renderPastOrders() {
    const container = document.getElementById('past-orders-section');
    if (!container) return;
    const searchTerm = document.getElementById('pastOrdersSearch').value.toLowerCase();
    container.innerHTML = '';

    const ordersToRender = (appState.allSupplierOrders || []).filter(order => 
        order.supplierName.toLowerCase().includes(searchTerm) || 
        String(order.orderNumber).padStart(4, '0').includes(searchTerm)
    );

     if (ordersToRender.length === 0) {
        container.innerHTML = `<p class="text-gray-400 text-center p-4">Nenhum pedido anterior encontrado.</p>`;
        return;
    }

    ordersToRender.sort((a,b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

    ordersToRender.forEach(order => {
        const orderEl = document.createElement('div');
        const isEditing = order.id === editingOrderId;
        orderEl.className = `bg-gray-800/80 p-4 rounded-xl shadow-sm border border-gray-700 transition-all duration-300 ${isEditing ? 'is-editing' : ''}`;

        const header = document.createElement('div');
        header.className = 'group-header flex flex-wrap justify-between items-center cursor-pointer gap-x-4 gap-y-2';
        header.innerHTML = `
            <div class="flex-grow">
                 <h3 class="font-bold text-lg text-indigo-400">Pedido #${String(order.orderNumber).padStart(4, '0')}</h3>
                 <p class="text-sm text-gray-400">${order.supplierName}</p>
            </div>
             <div class="flex-shrink-0 text-right">
                <p class="text-sm text-gray-300">Custo: <strong class="text-red-400">${formatCurrency(order.totalCost)}</strong></p>
                <p class="text-sm text-gray-300">Lucro Potencial: <strong class="text-green-400">${formatCurrency(order.potentialProfit)}</strong></p>
            </div>
            <div class="flex items-center gap-4 text-lg">
                 <button class="edit-order-btn text-gray-400 hover:text-blue-400" data-id="${order.id}"><i class="fas fa-pencil-alt"></i></button>
                 <button class="download-pdf-btn text-gray-400 hover:text-green-400" data-id="${order.id}"><i class="fas fa-print"></i></button>
                 <button class="delete-order-btn text-gray-400 hover:text-red-400" data-id="${order.id}"><i class="fas fa-trash-alt"></i></button>
                 <i class="fas fa-chevron-down group-header-icon text-gray-400"></i>
            </div>
        `;

        const body = document.createElement('div');
        body.className = 'variations-container mt-4 pt-4 border-t border-gray-700 space-y-2';
        order.items.forEach(item => {
            body.innerHTML += `
                <div class="flex justify-between items-center text-sm">
                    <p class="text-gray-300">${item.quantity}x ${item.productName} - ${item.color}</p>
                    <p class="text-gray-400">${formatCurrency((item.totalCostWithTaxes || 0) / item.quantity)}/unid.</p>
                </div>
            `;
        });

        header.addEventListener('click', (e) => {
            if(!e.target.closest('button')) {
                header.classList.toggle('open');
            }
        });
        
        orderEl.appendChild(header);
        orderEl.appendChild(body);
        container.appendChild(orderEl);
    });
}

function handleAddToOrder(productId, sku, quantityToAdd, observation = '') {
    const container = document.getElementById('orderItemsContainer');
    const placeholder = document.getElementById('orderItemsPlaceholder');

    const product = (appState.allProducts || []).find(p => p.id === productId);
    const variation = product?.variations.find(v => v.sku === sku);
    if (!product || !variation) return;
    
    const compositeId = `${productId}|${sku}`;
    const existingCard = container.querySelector(`[data-composite-id="${compositeId}"]`);

    if (existingCard) {
        const qtyInput = existingCard.querySelector('.order-item-qty');
        qtyInput.value = parseInt(qtyInput.value) + quantityToAdd;
        return;
    }

    placeholder.classList.add('hidden');
    const card = document.createElement('div');
    card.className = 'order-item-card bg-gray-700 p-3 rounded-lg flex gap-4 items-center w-full';
    card.dataset.compositeId = compositeId;

    card.innerHTML = `
        <img src="${variation.imageUrl || 'https://placehold.co/80x80/374151/9ca3af?text=IMG'}" onerror="this.onerror=null;this.src='https://placehold.co/80x80/374151/9ca3af?text=IMG';" alt="${product.name}" class="w-16 h-16 object-cover rounded-md flex-shrink-0">
        <div class="flex-grow space-y-2">
            <p class="font-bold text-white leading-tight">${product.name} - ${variation.color}</p>
            <input type="text" class="order-item-obs bg-gray-600 w-full p-1.5 rounded-md text-sm" placeholder="Observação (opcional)" value="${observation}">
        </div>
        <div class="flex flex-col items-end gap-2">
            <div class="flex items-center gap-2">
                <label class="text-sm text-gray-400">Qtd:</label>
                <input type="number" class="order-item-qty bg-gray-600 w-20 p-1.5 rounded-md text-center" value="${quantityToAdd}" min="1">
            </div>
            <button type="button" class="remove-order-item-btn text-red-500 hover:text-red-700 text-lg">
                <i class="fas fa-trash-alt"></i>
            </button>
        </div>
    `;
    container.appendChild(card);
}

function handleRemoveFromOrder(button) {
    const card = button.closest('.order-item-card');
    const container = document.getElementById('orderItemsContainer');
    const placeholder = document.getElementById('orderItemsPlaceholder');
    card.remove();
    if (container.children.length === 1) { 
        placeholder.classList.remove('hidden');
    }
}

function calculateOrderMetrics(itemsCards) {
    let totalCost = 0;
    let potentialProfit = 0;
    const orderItems = [];
    const productRefs = [];

    itemsCards.forEach(card => {
        const [productId, sku] = card.dataset.compositeId.split('|');
        const quantity = parseInt(card.querySelector('.order-item-qty').value);
        const observation = card.querySelector('.order-item-obs').value;
        const product = (appState.allProducts || []).find(p => p.id === productId);
        const variation = product?.variations.find(v => v.sku === sku);

        if(product && variation) {
             const costPrice = product.costPrice || 0;
             const salePrice = product.salePrice || 0;
             
             // Custo total para o lojista (Custo Base + IPI)
             const baseItemCost = costPrice * quantity;
             const ipiValue = baseItemCost * ((product.ipiPercentage || 0) / 100);
             const totalItemCost = baseItemCost + ipiValue; 
             
             // Receita total da venda
             const totalSaleValue = salePrice * quantity;

             // Deduções da venda para calcular o lucro
             const icmsPercent = appState.userSettings.salesTaxPercentage || 0;
             const icmsValue = totalSaleValue * (icmsPercent / 100);

             const platformFeePercent = 20; // 20% fixo para a estimativa, conforme solicitado
             const platformFeeValue = totalSaleValue * (platformFeePercent / 100);
             
             // Cálculo do Lucro Potencial
             const itemProfit = totalSaleValue - totalItemCost - icmsValue - platformFeeValue;

             totalCost += totalItemCost;
             potentialProfit += itemProfit;
             
             orderItems.push({
                productId,
                productName: product.name,
                sku,
                color: variation.color,
                quantity,
                costPrice: costPrice,
                totalCostWithTaxes: totalItemCost, 
                salePrice: salePrice,
                imageUrl: variation.imageUrl || '',
                observation: observation || ''
            });
            productRefs.push({ref: doc(db, `users/${appState.currentUserId}/products`, productId), quantity, sku});
        }
    });
    return { orderItems, totalCost, potentialProfit, productRefs };
}

async function handleFinalizeOrder() {
    if (editingOrderId) {
        await handleUpdateOrder();
    } else {
        await handleCreateOrder();
    }
}

async function handleCreateOrder() {
    const btn = document.getElementById('finalize-order-btn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>A Finalizar...';

    const supplierId = document.getElementById('pdfSupplierSelect').value;
    const supplier = (appState.allSuppliers || []).find(s => s.id === supplierId);
    const itemsCards = document.querySelectorAll('#orderItemsContainer .order-item-card');
    
    if (!supplierId || itemsCards.length === 0) {
        showToast("Selecione um fornecedor e adicione itens ao pedido.", "error"); 
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-check-circle mr-2"></i> Finalizar Pedido';
        return;
    }
    
    const { orderItems, totalCost, potentialProfit, productRefs } = calculateOrderMetrics(itemsCards);

    const lastOrder = (appState.allSupplierOrders || []).sort((a,b) => (b.orderNumber || 0) - (a.orderNumber || 0))[0];
    const newOrderNumber = (lastOrder?.orderNumber || 0) + 1;
    
    const paymentMethod = document.getElementById('paymentMethod').value;
    const paymentTerm = paymentMethod === 'prazo' ? parseInt(document.getElementById('paymentTerm').value) || 30 : 0;

    const newOrderPayload = {
        orderNumber: newOrderNumber,
        supplierId: supplier.id,
        supplierName: supplier.name,
        items: orderItems,
        totalCost,
        potentialProfit,
        createdAt: serverTimestamp(),
        paymentMethod,
        paymentTerm,
    };
    
    const basePath = `users/${appState.currentUserId}`;
    const ordersCollectionRef = collection(db, `${basePath}/supplier_orders`);

    try {
        const orderDocRef = await addDoc(ordersCollectionRef, newOrderPayload);

        const newOrderForState = {
            ...newOrderPayload,
            id: orderDocRef.id,
            createdAt: { seconds: Math.floor(Date.now() / 1000) } 
        };

        appState.allSupplierOrders = [newOrderForState, ...(appState.allSupplierOrders || [])];

        const batch = writeBatch(db);
        
        for(const prodRef of productRefs) {
            const product = appState.allProducts.find(p => p.id === prodRef.ref.id);
            if (!product) throw `Produto com ID ${prodRef.ref.id} não encontrado!`;
            
            const updatedVariations = (product.variations || []).map(v => {
                if (v.sku === prodRef.sku) {
                    return { ...v, stock: (v.stock || 0) + prodRef.quantity };
                }
                return v;
            });
            const stock = updatedVariations.reduce((acc, v) => acc + (v.stock || 0), 0);
            batch.update(prodRef.ref, { variations: updatedVariations, stock: stock });
        }
        await batch.commit();
        
        handleCancelEditOrder(); 
        showToast("Pedido finalizado e stock atualizado!", "success");

        const pdfType = document.getElementById('simplified-pdf-toggle').checked ? 'simple' : 'visual';
        await handleGeneratePdf(newOrderForState, pdfType);

    } catch (error) {
        console.error("Erro ao finalizar o pedido:", error);
        showToast(`Erro ao finalizar pedido: ${error.message}`, "error");
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-check-circle mr-2"></i> Finalizar Pedido';
    }
}

async function handleUpdateOrder() {
    const btn = document.getElementById('finalize-order-btn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>A Salvar...';

    const originalOrder = (appState.allSupplierOrders || []).find(o => o.id === editingOrderId);
    if (!originalOrder) {
        showToast("Erro: Pedido original não encontrado.", "error");
        handleCancelEditOrder();
        return;
    }
    
    const itemsCards = document.querySelectorAll('#orderItemsContainer .order-item-card');
    const { orderItems, totalCost, potentialProfit } = calculateOrderMetrics(itemsCards);
    
    const paymentMethod = document.getElementById('paymentMethod').value;
    const paymentTerm = paymentMethod === 'prazo' ? parseInt(document.getElementById('paymentTerm').value) || 30 : 0;

    const updatedOrderData = {
        items: orderItems,
        totalCost,
        potentialProfit,
        paymentMethod,
        paymentTerm,
        updatedAt: serverTimestamp()
    };

    const orderDocRef = doc(db, `users/${appState.currentUserId}/supplier_orders`, editingOrderId);

    try {
        await runTransaction(db, async (transaction) => {
            const productIds = new Set([
                ...originalOrder.items.map(item => item.productId),
                ...updatedOrderData.items.map(item => item.productId)
            ]);
            
            const productDocs = await Promise.all(
                Array.from(productIds).map(id => transaction.get(doc(db, `users/${appState.currentUserId}/products`, id)))
            );
            
            const productsData = {};
            productDocs.forEach(doc => {
                if (doc.exists()) productsData[doc.id] = doc.data();
            });

            originalOrder.items.forEach(item => {
                const product = productsData[item.productId];
                if (product && product.variations) {
                    const variation = product.variations.find(v => v.sku === item.sku);
                    if (variation) variation.stock = (variation.stock || 0) - item.quantity;
                }
            });

            updatedOrderData.items.forEach(item => {
                const product = productsData[item.productId];
                 if (product && product.variations) {
                    const variation = product.variations.find(v => v.sku === item.sku);
                    if (variation) variation.stock = (variation.stock || 0) + item.quantity;
                }
            });

            for (const id of productIds) {
                if(productsData[id]) {
                    const stock = productsData[id].variations.reduce((acc, v) => acc + (v.stock || 0), 0);
                    transaction.update(doc(db, `users/${appState.currentUserId}/products`, id), { variations: productsData[id].variations, stock: stock });
                }
            }
            transaction.update(orderDocRef, updatedOrderData);
        });

        const orderIndex = appState.allSupplierOrders.findIndex(o => o.id === editingOrderId);
        if (orderIndex !== -1) {
            appState.allSupplierOrders[orderIndex] = {
                ...appState.allSupplierOrders[orderIndex],
                ...updatedOrderData,
                updatedAt: { seconds: Math.floor(Date.now() / 1000) } 
            };
        }

        showToast("Pedido atualizado com sucesso!", "success");
        handleCancelEditOrder();

    } catch (error) {
        console.error("Erro ao atualizar pedido:", error);
        showToast(`Erro ao atualizar pedido: ${error.message}`, "error");
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-save mr-2"></i> Salvar Edição';
    }
}

function handleCancelEditOrder() {
    editingOrderId = null;
    
    const container = document.getElementById('orderItemsContainer');
    const placeholder = document.getElementById('orderItemsPlaceholder');
    container.innerHTML = '';
    container.appendChild(placeholder);
    placeholder.classList.remove('hidden');
    document.getElementById('pdfSupplierSelect').value = '';
    document.getElementById('orderProductSearch').value = '';
    document.getElementById('paymentMethod').value = 'vista';
    document.getElementById('payment-term-container').classList.add('hidden');

    updateOrderUIEditMode(false);
    renderPastOrders(); 
    renderOrderableProductList();
}

function updateOrderUIEditMode(isEditing) {
    const finalizeBtn = document.getElementById('finalize-order-btn');
    const draftBtn = document.getElementById('draft-pdf-btn');
    const cancelBtn = document.getElementById('cancel-edit-order-btn');

    if (isEditing) {
        finalizeBtn.innerHTML = '<i class="fas fa-save mr-2"></i> Salvar Edição';
        finalizeBtn.classList.remove('bg-indigo-600', 'hover:bg-indigo-700');
        finalizeBtn.classList.add('bg-orange-500', 'hover:bg-orange-600');
        draftBtn.parentElement.classList.add('hidden'); // Oculta a div pai
        cancelBtn.classList.remove('hidden');
        cancelBtn.parentElement.classList.remove('hidden'); // Garante que a div pai do cancelar esteja visível
    } else {
        finalizeBtn.innerHTML = '<i class="fas fa-check-circle mr-2"></i> Finalizar Pedido';
        finalizeBtn.classList.remove('bg-orange-500', 'hover:bg-orange-600');
        finalizeBtn.classList.add('bg-indigo-600', 'hover:bg-indigo-700');
        draftBtn.parentElement.classList.remove('hidden'); // Mostra a div pai
        cancelBtn.classList.add('hidden');
    }
}

async function handleGeneratePdf(order, pdfType, type = "Final") {
     if (pdfType === 'simple') {
        await handleGenerateSimplePdf(order, type);
    } else {
        await handleGenerateVisualPdf(order, type);
    }
}

async function handleGenerateSimplePdf(order, type) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const orderNumber = order.orderNumber || ((appState.allSupplierOrders || []).length + 1);
    const title = type === 'Rascunho' ? "Rascunho de Pedido" : `Pedido #${String(orderNumber).padStart(4, '0')}`;
    const fileNameOrderNumber = type === 'Rascunho' ? 'RASCUNHO' : String(orderNumber).padStart(4, '0');
    const margin = 14;

    doc.setFontSize(22);
    doc.setFont("helvetica", "bold");
    doc.text(title, margin, 22);
    
    doc.setLineWidth(0.5);
    doc.line(margin, 25, doc.internal.pageSize.width - margin, 25); 

    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text("Fornecedor:", margin, 32);
    doc.setFont("helvetica", "normal");
    doc.text(order.supplierName, margin + 26, 32);
    
    doc.setFont("helvetica", "bold");
    doc.text("PDF Simplificado", doc.internal.pageSize.width / 2, 32, { align: 'center' });
    
    doc.setFont("helvetica", "bold");
    doc.text("Data:", doc.internal.pageSize.width - margin - 20, 32, { align: 'right' });
    doc.setFont("helvetica", "normal");
    doc.text(new Date().toLocaleDateString('pt-BR'), doc.internal.pageSize.width - margin, 32, { align: 'right' });
    
    const head = [['SKU', 'Produto', 'Cor', 'Observação', 'QNT']];
    const body = order.items.map(item => [item.sku || 'N/A', item.productName, item.color || 'Padrão', item.observation || '', item.quantity]);
    
    doc.autoTable({
        head: head,
        body: body,
        startY: 40,
        theme: 'striped',
        headStyles: { fillColor: [41, 128, 185] }
    });

    doc.save(`pedido_${fileNameOrderNumber}_${order.supplierName.replace(/\s/g, '_')}.pdf`);
}

async function handleGenerateVisualPdf(order, type) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    const orderNumber = order.orderNumber || 'Rascunho';
    const title = type === 'Rascunho' ? "Rascunho de Pedido" : `Pedido #${String(orderNumber).padStart(4, '0')}`;
    const fileNameOrderNumber = type === 'Rascunho' ? 'RASCUNHO' : String(orderNumber).padStart(4, '0');
    const margin = 14;

    doc.setFontSize(22);
    doc.setFont("helvetica", "bold");
    doc.text(title, margin, 22);
    
    doc.setLineWidth(0.5);
    doc.line(margin, 25, doc.internal.pageSize.width - margin, 25); 

    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text("Fornecedor:", margin, 32);
    doc.setFont("helvetica", "normal");
    doc.text(order.supplierName, margin + 26, 32);

    doc.setFont("helvetica", "bold");
    doc.text("PDF Completo", doc.internal.pageSize.width / 2, 32, { align: 'center' });

    doc.setFont("helvetica", "bold");
    doc.text("Data:", doc.internal.pageSize.width - margin - 20, 32, { align: 'right' });
    doc.setFont("helvetica", "normal");
    doc.text(new Date().toLocaleDateString('pt-BR'), doc.internal.pageSize.width - margin, 32, { align: 'right' });
    
    let currentY = 45;
    const pageHeight = doc.internal.pageSize.height;
    
    const imagePromises = order.items.map(item => loadImageAsBase64(item.imageUrl || '', 2)); 
    const loadedImages = await Promise.all(imagePromises);

    for (let i = 0; i < order.items.length; i++) {
        const item = order.items[i];
        const imageData = loadedImages[i];
        
        const itemHeight = item.observation ? 38 : 32;

        if (currentY + itemHeight > pageHeight - margin) { 
            doc.addPage();
            currentY = margin;
        }
        
        doc.setFillColor(243, 244, 246); 
        doc.roundedRect(margin, currentY, doc.internal.pageSize.width - (margin * 2), itemHeight, 3, 3, 'F');
        
        const imgBoxSize = 26;
        const x = margin + 3;
        const y = currentY + (itemHeight - imgBoxSize) / 2;
        
        doc.addImage(imageData.base64, imageData.format, x, y, imgBoxSize, imgBoxSize); 
        
        const textX = margin + 35;
        let textY = currentY + 9;

        doc.setFontSize(12);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(17, 24, 39);
        doc.text(item.productName, textX, textY);
        textY += 6;

        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(107, 114, 128);
        doc.text(`Cor: ${item.color || 'Padrão'} | SKU: ${item.sku || 'N/A'}`, textX, textY);
        textY +=5;
        if (item.observation) {
            doc.setFont("helvetica", "italic");
            doc.setTextColor(55, 65, 81);
            doc.text(`Obs: ${item.observation}`, textX, textY);
        }
        
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(17, 24, 39);
        doc.text(`Qtd: ${item.quantity}`, doc.internal.pageSize.width - margin - 5, currentY + (itemHeight / 2) + 3, { align: 'right' });

        currentY += itemHeight + 5;
    }
    
    doc.save(`pedido_${fileNameOrderNumber}_${order.supplierName.replace(/\s/g, '_')}.pdf`);
}

export function initPedidos() {
    document.getElementById('orderable-product-list').addEventListener('click', (e) => {
        const productItem = e.target.closest('.product-order-item');
        if (productItem) {
            handleAddToOrder(productItem.dataset.productId, productItem.dataset.sku, 1);
        }
    });

    document.getElementById('orderItemsContainer').addEventListener('click', (e) => {
        const removeBtn = e.target.closest('.remove-order-item-btn');
        if (removeBtn) { 
            handleRemoveFromOrder(removeBtn);
        }
    });
    
    document.getElementById('finalize-order-btn').addEventListener('click', handleFinalizeOrder);
    document.getElementById('cancel-edit-order-btn').addEventListener('click', handleCancelEditOrder);
    
    document.getElementById('draft-pdf-btn').addEventListener('click', () => {
        const supplierId = document.getElementById('pdfSupplierSelect').value;
        const supplier = (appState.allSuppliers || []).find(s => s.id === supplierId);
        const itemsCards = document.querySelectorAll('#orderItemsContainer .order-item-card');

        if (!supplier || itemsCards.length === 0) {
             showToast("Selecione um fornecedor e adicione itens ao rascunho.", "error");
             return;
        }
        const { orderItems } = calculateOrderMetrics(itemsCards);
        const pdfType = document.getElementById('simplified-pdf-toggle').checked ? 'simple' : 'visual';
        handleGeneratePdf({supplierName: supplier.name, items: orderItems}, pdfType, 'Rascunho');
    });

    document.getElementById('pdfSupplierSelect').addEventListener('change', applyProductFilter);
    document.getElementById('orderProductSearch').addEventListener('input', applyProductFilter);

    document.getElementById('paymentMethod').addEventListener('change', (e) => {
        const termContainer = document.getElementById('payment-term-container');
        if (e.target.value === 'prazo') {
            termContainer.classList.remove('hidden');
        } else {
            termContainer.classList.add('hidden');
        }
    });

    document.getElementById('pastOrdersSearch').addEventListener('input', renderPastOrders);

    document.getElementById('past-orders-section').addEventListener('click', (e) => {
        const editBtn = e.target.closest('.edit-order-btn');
        const pdfBtn = e.target.closest('.download-pdf-btn');
        const deleteBtn = e.target.closest('.delete-order-btn');
        
        if (editBtn) handleEditOrderClick(editBtn.dataset.id);
        if (pdfBtn) handleDownloadPdfClick(pdfBtn.dataset.id);
        if (deleteBtn) handleDeleteOrderClick(deleteBtn.dataset.id);
    });
}

function handleEditOrderClick(orderId) {
    const order = (appState.allSupplierOrders || []).find(o => o.id === orderId);
    if(!order) return;

    editingOrderId = orderId;
    
    document.getElementById('pdfSupplierSelect').value = order.supplierId;
    document.getElementById('paymentMethod').value = order.paymentMethod || 'vista';
    document.getElementById('payment-term-container').classList.toggle('hidden', order.paymentMethod !== 'prazo');
    document.getElementById('paymentTerm').value = order.paymentTerm || 30;

    const container = document.getElementById('orderItemsContainer');
    const placeholder = document.getElementById('orderItemsPlaceholder');
    container.innerHTML = '';
    container.appendChild(placeholder);

    order.items.forEach(item => {
        handleAddToOrder(item.productId, item.sku, item.quantity, item.observation);
    });

    updateOrderUIEditMode(true);
    showToast(`Editando Pedido #${String(order.orderNumber).padStart(4, '0')}.`, 'info');
    document.getElementById('order-creation-panel').scrollIntoView({ behavior: 'smooth' });
    renderPastOrders(); 
    document.getElementById('pdfSupplierSelect').dispatchEvent(new Event('change'));
}

function handleDownloadPdfClick(orderId) {
    const order = (appState.allSupplierOrders || []).find(o => o.id === orderId);
    if(!order) return;
    const pdfType = document.getElementById('simplified-pdf-toggle').checked ? 'simple' : 'visual';
    handleGeneratePdf(order, pdfType);
}

function handleDeleteOrderClick(orderId) {
    const order = (appState.allSupplierOrders || []).find(o => o.id === orderId);
    if (!order) return;

    openModal('confirmation-modal');
    document.getElementById('confirmation-message').textContent = `Excluir o Pedido #${String(order.orderNumber).padStart(4, '0')}? Esta ação é irreversível e NÃO irá restaurar o stock dos produtos.`;
    document.getElementById('confirm-action-btn').onclick = async () => {
        try {
            const docRef = doc(db, 'users', appState.currentUserId, 'supplier_orders', orderId);
            await deleteDoc(docRef);
            showToast('Pedido excluído com sucesso.');
        } catch (error) {
            console.error("Erro ao excluir pedido:", error);
            showToast('Erro ao excluir o pedido.', 'error');
        } finally {
            closeModal();
        }
    };
}

