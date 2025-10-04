import { db } from '../config/firebase.js';
import { collection, doc, setDoc, deleteDoc, getDocs, writeBatch, Timestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showToast, openModal, closeModal } from '../utils/ui.js';
import { formatCurrency } from '../utils/formatters.js';
import { state as appState } from '../services/store.js';

function logToNfeConsole(message, type = 'info') {
    const consoleEl = document.getElementById('nfe-console-log');
    if (!consoleEl) return;
    const logEntry = document.createElement('p');
    const typeMap = {
        success: 'log-success',
        error: 'log-error',
        info: 'log-info',
        warn: 'log-warn'
    };
    logEntry.className = typeMap[type] || 'text-gray-400';
    logEntry.textContent = `[${new Date().toLocaleTimeString('pt-BR')}] ${message}`;
    consoleEl.appendChild(logEntry);
    consoleEl.scrollTop = consoleEl.scrollHeight;
}

/**
 * Processa e salva os arquivos XML da NF-e no Firestore.
 * Após salvar, retorna o objeto de dados completo para atualização manual do estado.
 */
function parseNfeXml(file) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const xmlString = e.target.result;
                const parser = new DOMParser();
                const xmlDoc = parser.parseFromString(xmlString, "application/xml");

                const errorNode = xmlDoc.querySelector('parsererror');
                if (errorNode) {
                    throw new Error('XML malformado.');
                }

                const nfeKey = xmlDoc.querySelector('infNFe')?.getAttribute('Id')?.replace('NFe', '');
                if (!nfeKey) {
                    throw new Error('Chave da NF-e não encontrada.');
                }

                if ((appState.allNfeData || []).some(nfe => nfe.id === nfeKey)) {
                    resolve({ status: 'duplicate', fileName: file.name });
                    return;
                }

                const getText = (tag) => xmlDoc.querySelector(tag)?.textContent || '';

                const additionalInfo = getText('infAdic infCpl');
                const match = additionalInfo.match(/pedido:\s*([A-Z0-9]+)/i);
                const orderId = match ? match[1] : 'N/A';

                const products = Array.from(xmlDoc.querySelectorAll('det')).map((det, index) => ({
                    name: getText(`det[nItem="${index + 1}"] > prod > xProd`),
                    quantity: parseFloat(getText(`det[nItem="${index + 1}"] > prod > qCom`)) || 0
                }));

                const nfeData = {
                    fileName: file.name,
                    clientName: getText('dest > xNome'),
                    issueDate: Timestamp.fromDate(new Date(getText('dhEmi'))),
                    totalValue: parseFloat(getText('vNF')) || 0,
                    freightValue: parseFloat(getText('vFrete')) || 0,
                    discountValue: parseFloat(getText('vDesc')) || 0,
                    products: products,
                    orderId: orderId
                };

                const nfeDocRef = doc(db, `users/${appState.currentUserId}/nfe_data`, nfeKey);
                await setDoc(nfeDocRef, nfeData);
                
                // Retorna o objeto completo para ser adicionado ao estado local
                resolve({ status: 'success', fileName: file.name, data: { id: nfeKey, ...nfeData } });

            } catch (error) {
                resolve({ status: 'error', fileName: file.name, error: error });
            }
        };
        reader.onerror = (error) => {
            resolve({ status: 'error', fileName: file.name, error: error });
        };
        reader.readAsText(file);
    });
}

/**
 * Lida com a seleção de arquivos, processa-os e atualiza a UI localmente.
 */
async function handleNfeFiles(files) {
    const filePromises = [];
    for (const file of files) {
        if (file.type === 'text/xml' || file.name.toLowerCase().endsWith('.xml')) {
            filePromises.push(parseNfeXml(file));
        }
    }

    if (filePromises.length === 0) return;

    logToNfeConsole(`A processar ${filePromises.length} ficheiro(s)...`, 'info');

    const results = await Promise.allSettled(filePromises);

    let successCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;
    const newNfes = []; // Array para coletar novos arquivos processados

    results.forEach(result => {
        if (result.status === 'fulfilled') {
            const res = result.value;
            if (res.status === 'success') {
                successCount++;
                newNfes.push(res.data); // Coleta os dados do arquivo processado com sucesso
                logToNfeConsole(`SUCESSO: ${res.fileName} processado.`, 'success');
            } else if (res.status === 'duplicate') {
                duplicateCount++;
                logToNfeConsole(`AVISO: ${res.fileName} já existe (duplicado).`, 'warn');
            } else if (res.status === 'error') {
                errorCount++;
                logToNfeConsole(`ERRO: Falha ao processar ${res.fileName}. Motivo: ${res.error.message}`, 'error');
            }
        } else {
            errorCount++;
            logToNfeConsole(`ERRO INESPERADO: Um ficheiro não pôde ser processado.`, 'error');
        }
    });

    const summaryMessage = `Concluído: ${successCount} salvo(s), ${duplicateCount} duplicado(s), ${errorCount} com erro(s).`;
    logToNfeConsole(summaryMessage, 'info');

    // **CORREÇÃO FINAL**: Se novos arquivos foram adicionados, atualiza o array local
    // e depois chama a renderização. É mais eficiente e evita condições de corrida.
    if (newNfes.length > 0) {
        // Adiciona os novos arquivos ao início do array de dados existente
        appState.allNfeData = [...newNfes, ...(appState.allNfeData || [])];
        renderNfeComparison();
        logToNfeConsole('Lista de ficheiros atualizada na tela.', 'success');
    }

    const fileInput = document.getElementById('file-input');
    if (fileInput) fileInput.value = '';
}


/**
 * Limpa todos os dados de NF-e do Firestore e da tela.
 */
async function clearAllNfeDataFromFirestore() {
    const nfeCollectionRef = collection(db, `users/${appState.currentUserId}/nfe_data`);
    const querySnapshot = await getDocs(nfeCollectionRef);

    if (querySnapshot.empty) {
        showToast('Nenhum dado de NF-e para limpar.', 'info');
        return;
    };

    const batch = writeBatch(db);
    querySnapshot.forEach(doc => {
        batch.delete(doc.ref);
    });

    try {
        await batch.commit();
        
        // Limpa o estado local e atualiza a UI para refletir a exclusão.
        appState.allNfeData = [];
        renderNfeComparison();
        
        const fileInput = document.getElementById('file-input');
        if (fileInput) fileInput.value = '';
        logToNfeConsole('Todos os ficheiros de NF-e foram limpos do banco de dados.', 'info');
        showToast('Todos os dados de NF-e foram limpos.', 'success');
    } catch (error) {
        logToNfeConsole('Ocorreu um erro ao limpar os dados de NF-e.', 'error');
        showToast('Ocorreu um erro ao limpar os dados.', 'error');
    }
}

export function renderNfeComparison() {
    const fileListEl = document.getElementById('nfe-file-list');
    const diffCard = document.getElementById('nfe-diff-card');
    if (!fileListEl || !diffCard) {
        return;
    }

    const diffIconBg = document.getElementById('nfe-diff-icon-bg');
    const diffIcon = document.getElementById('nfe-diff-icon');
    const searchTermInput = document.getElementById('nfe-search-input');
    const fileCountEl = document.getElementById('nfe-file-count');
    const placeholderEl = document.getElementById('nfe-placeholder');

    if (!diffIconBg || !diffIcon || !searchTermInput || !fileCountEl || !placeholderEl) {
        return;
    }

    const searchTerm = searchTermInput.value.toLowerCase();
    const allNfeData = appState.allNfeData || [];
    const allSalesData = appState.allSales || [];

    const filteredData = allNfeData.filter(file => {
        const orderId = file.orderId || '';
        const clientName = file.clientName || '';
        const searchValue = `${clientName} ${file.totalValue} ${orderId}`.toLowerCase();
        return searchValue.includes(searchTerm);
    });

    document.getElementById('nfe-total-xml').textContent = formatCurrency(filteredData.reduce((sum, file) => sum + file.totalValue, 0));
    document.getElementById('nfe-total-system').textContent = formatCurrency(allSalesData.reduce((sum, sale) => sum + (sale.totalValue || 0), 0));
    const difference = filteredData.reduce((sum, file) => sum + file.totalValue, 0) - allSalesData.reduce((sum, sale) => sum + (sale.totalValue || 0), 0);
    document.getElementById('nfe-difference').textContent = formatCurrency(difference);

    diffCard.classList.remove('bg-green-800/50', 'bg-red-800/50');
    diffIconBg.classList.remove('bg-green-500/20', 'bg-red-500/20');
    diffIcon.className = 'text-2xl fas';

    if (Math.abs(difference) < 0.01) {
        diffCard.classList.add('bg-green-800/50');
        diffIconBg.classList.add('bg-green-500/20');
        diffIcon.classList.add('fa-check', 'text-green-400');
    } else {
        diffCard.classList.add('bg-red-800/50');
        diffIconBg.classList.add('bg-red-500/20');
        diffIcon.classList.add('fa-times', 'text-red-400');
    }

    fileCountEl.textContent = filteredData.length;
    if (filteredData.length > 0) {
        placeholderEl.classList.add('hidden');

        const groupedByMonth = filteredData.reduce((acc, file) => {
            const date = file.issueDate.toDate();
            const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
            if (!acc[monthKey]) {
                acc[monthKey] = { files: [], totalValue: 0, date: date };
            }
            acc[monthKey].files.push(file);
            acc[monthKey].totalValue += file.totalValue;
            return acc;
        }, {});

        const sortedMonths = Object.keys(groupedByMonth).sort().reverse();
        let html = '';
        const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

        sortedMonths.forEach(monthKey => {
            const group = groupedByMonth[monthKey];
            const monthName = monthNames[group.date.getMonth()];
            const year = group.date.getFullYear();

            html += `
                <div class="bg-gray-700/50 rounded-lg mb-4">
                    <div class="p-3 flex justify-between items-center cursor-pointer nfe-group-header">
                        <div>
                           <span class="font-bold text-lg">${monthName} / ${year}</span>
                           <span class="text-sm text-gray-400"> (${group.files.length} notas)</span>
                        </div>
                        <div class="flex items-center gap-4">
                            <span class="font-semibold text-purple-300">${formatCurrency(group.totalValue)}</span>
                            <i class="fas fa-chevron-down nfe-group-icon"></i>
                        </div>
                    </div>
                    <div class="nfe-details px-3 pt-2 space-y-2">`;

            group.files.sort((a, b) => (b.issueDate?.seconds || 0) - (a.issueDate?.seconds || 0)).forEach(file => {
                html += `
                    <div class="bg-gray-900/50 rounded-lg">
                        <div class="p-3 grid grid-cols-[1fr,auto] gap-4 items-center cursor-pointer nfe-item-header">
                            <div class="min-w-0">
                                <p class="text-sm font-semibold text-white truncate">${file.clientName}</p>
                                <p class="text-xs text-gray-400">${file.issueDate.toDate().toLocaleString('pt-BR')}</p>
                            </div>
                            <div class="flex items-center gap-4">
                                <span class="font-semibold text-purple-300">${formatCurrency(file.totalValue)}</span>
                                <i class="fas fa-chevron-down nfe-item-icon text-xs"></i>
                            </div>
                        </div>
                        <div class="nfe-details px-4 border-t border-gray-700">
                            <div class="text-xs text-gray-300 space-y-1 py-2">
                                <p class="break-all"><strong>ID do Pedido:</strong> <span class="font-mono">${file.orderId || 'N/A'}</span></p>
                                <p><strong>Produtos:</strong></p>
                                <ul class="list-disc pl-5 space-y-1">
                                    ${file.products.map(p => `<li class="break-words">${p.quantity}x ${p.name}</li>`).join('')}
                                </ul>
                                <p><strong>Frete:</strong> ${formatCurrency(file.freightValue)}</p>
                                <p><strong>Desconto:</strong> ${formatCurrency(file.discountValue)}</p>
                            </div>
                        </div>
                    </div>`;
            });

            html += `</div></div>`;
        });
        fileListEl.innerHTML = html;
    } else {
        placeholderEl.classList.remove('hidden');
        placeholderEl.textContent = searchTerm ? 'Nenhum resultado encontrado.' : 'Nenhum ficheiro carregado.';
        fileListEl.innerHTML = '';
    }
}


export function initNfeContador() {
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');

    if (!dropZone || !fileInput) {
        return;
    }

    if (dropZone.dataset.initialized === 'true') {
        return;
    }
    dropZone.dataset.initialized = 'true';

    dropZone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => handleNfeFiles(e.target.files));
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        handleNfeFiles(e.dataTransfer.files);
    });

    document.getElementById('nfe-clear-btn').addEventListener('click', () => {
        openModal('confirmation-modal');
        document.getElementById('confirmation-message').textContent = `Tem certeza que deseja apagar TODOS os dados de NF-e? Esta ação não pode ser desfeita.`;
        document.getElementById('confirm-action-btn').onclick = async () => {
            await clearAllNfeDataFromFirestore();
            closeModal();
        };
    });

    document.getElementById('nfe-clear-log-btn').addEventListener('click', () => {
        const consoleEl = document.getElementById('nfe-console-log');
        if (consoleEl) consoleEl.innerHTML = '';
        logToNfeConsole('Console limpo.', 'info');
    });

    document.getElementById('nfe-search-input').addEventListener('input', renderNfeComparison);

    document.getElementById('nfe-file-list').addEventListener('click', (e) => {
        const header = e.target.closest('.nfe-item-header, .nfe-group-header');
        if (header) {
            header.classList.toggle('open');
            const content = header.nextElementSibling;
            if (content) {
                content.classList.toggle('open');
                if (content.classList.contains('open')) {
                    content.style.maxHeight = content.scrollHeight + 'px';
                    content.style.opacity = '1';
                } else {
                    content.style.maxHeight = '0';
                    content.style.opacity = '0';
                }
            }
        }
    });
}

