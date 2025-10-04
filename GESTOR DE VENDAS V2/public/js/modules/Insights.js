import { state as appState } from '../services/store.js';
import { formatCurrency } from '../utils/formatters.js';

let currentInsightsFilter = 'this_month';
let currentMonth = new Date().getMonth();
let currentYear = new Date().getFullYear();

function getSalesForPeriod(startDate, endDate) {
    const allSales = appState.allSales || [];
    if (!startDate || !endDate) return allSales;
    return allSales.filter(sale => {
        const saleDate = sale.createdAt?.toDate();
        return saleDate >= startDate && saleDate < endDate;
    });
}

function getCostsForPeriod(startDate, endDate) {
    const allCosts = appState.allExtraCosts || [];
    if (!startDate || !endDate) return allCosts;
    return allCosts.filter(cost => {
        const costDate = cost.createdAt?.toDate();
        return costDate >= startDate && costDate < endDate;
    });
}

function applyInsightsFilter() {
    const now = new Date();
    let startDate, endDate;

    switch (currentInsightsFilter) {
        case 'today':
            startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
            break;
        case 'this_month':
            startDate = new Date(now.getFullYear(), now.getMonth(), 1);
            endDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
            break;
        case 'last_month':
            startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            endDate = new Date(now.getFullYear(), now.getMonth(), 1);
            break;
        case 'this_year':
            startDate = new Date(now.getFullYear(), 0, 1);
            endDate = new Date(now.getFullYear() + 1, 0, 1);
            break;
        case 'custom':
            const fromStr = document.getElementById('insights-date-from').value;
            const toStr = document.getElementById('insights-date-to').value;
            if (fromStr && toStr) {
                const [fromY, fromM, fromD] = fromStr.split('-').map(Number);
                startDate = new Date(fromY, fromM - 1, fromD);

                const [toY, toM, toD] = toStr.split('-').map(Number);
                endDate = new Date(toY, toM - 1, toD);
                endDate.setDate(endDate.getDate() + 1); // Adiciona 1 dia para incluir a data final
            } else {
                // Se as datas não estiverem definidas, usa o dia atual como padrão
                startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
            }
            break;
        case 'all':
        default:
            startDate = new Date(0); // Início dos tempos
            endDate = new Date(8640000000000000); // Fim dos tempos
            break;
    }
    
    const salesForPeriod = getSalesForPeriod(startDate, endDate);
    const costsForPeriod = getCostsForPeriod(startDate, endDate);
    
    renderCalendar(currentYear, currentMonth);
    renderSummaryCards(salesForPeriod, costsForPeriod);
    renderTopProducts(salesForPeriod);
}

function renderCalendar(year, month) {
    const calendarViewEl = document.getElementById('monthly-calendar-view');
    const calendarTitleEl = document.getElementById('calendar-title');
    if (!calendarViewEl || !calendarTitleEl) return;

    const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
    calendarTitleEl.textContent = `${monthNames[month]} de ${year}`;
    
    const firstDayOfMonth = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startingDay = firstDayOfMonth.getDay();

    let calendarHTML = `<div class="calendar-grid">`;
    const dayHeaders = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    dayHeaders.forEach(day => calendarHTML += `<div class="calendar-header">${day}</div>`);

    for (let i = 0; i < startingDay; i++) {
        calendarHTML += `<div class="calendar-day other-month"></div>`;
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const dayStart = new Date(year, month, day);
        const dayEnd = new Date(year, month, day + 1);
        const dailySales = getSalesForPeriod(dayStart, dayEnd);
        const dailyCosts = getCostsForPeriod(dayStart, dayEnd);

        const salesProfit = dailySales.reduce((sum, sale) => sum + (sale.profit || 0), 0);
        const totalExtraCosts = dailyCosts.reduce((sum, cost) => sum + (cost.value || 0), 0);
        const netProfit = salesProfit - totalExtraCosts;
        
        const itemsSold = dailySales.reduce((sum, sale) => sum + (sale.quantity || 0), 0);
        
        const hasData = dailySales.length > 0 || dailyCosts.length > 0;
        let dayClass = 'calendar-day';
        let profitHTML = '';

        if(hasData) {
             if (netProfit >= 0) {
                dayClass += ' has-profit';
                profitHTML = `<div class="calendar-profit">${formatCurrency(netProfit)}</div>`;
             } else {
                 dayClass += ' has-loss';
                 profitHTML = `<div class="calendar-loss">${formatCurrency(netProfit)}</div>`;
             }
        }
        
        calendarHTML += `
            <div class="${dayClass}">
                <div class="calendar-day-number">${day}</div>
                <div class="calendar-day-data">
                    ${profitHTML}
                    ${itemsSold > 0 ? `<div class="calendar-items">${itemsSold} item(s)</div>` : ''}
                </div>
            </div>
        `;
    }
    
    calendarHTML += `</div>`;
    calendarViewEl.innerHTML = calendarHTML;
}


function renderSummaryCards(salesData, costsData) {
    const salesProfit = salesData.reduce((sum, sale) => sum + (sale.profit || 0), 0);
    const totalExtraCosts = costsData.reduce((sum, cost) => sum + (cost.value || 0), 0);
    const netProfit = salesProfit - totalExtraCosts;
    
    const totalRevenue = salesData.reduce((sum, sale) => sum + (sale.totalValue || 0), 0);
    const totalItems = salesData.reduce((sum, sale) => sum + (sale.quantity || 0), 0);
    const totalIcms = salesData.reduce((sum, sale) => sum + (sale.icmsValue || 0), 0);
    
    // For daily profit, we need to filter for today specifically
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    
    const dailySales = getSalesForPeriod(startOfToday, endOfToday);
    const dailyCosts = getCostsForPeriod(startOfToday, endOfToday);
    const dailySalesProfit = dailySales.reduce((sum, sale) => sum + (sale.profit || 0), 0);
    const dailyExtraCosts = dailyCosts.reduce((sum, cost) => sum + (cost.value || 0), 0);
    const dailyNetProfit = dailySalesProfit - dailyExtraCosts;

    document.getElementById('insights-daily-profit').textContent = formatCurrency(dailyNetProfit);
    document.getElementById('insights-total-profit').textContent = formatCurrency(netProfit);
    document.getElementById('insights-total-revenue').textContent = formatCurrency(totalRevenue);
    document.getElementById('insights-total-items').textContent = Math.round(totalItems);
    document.getElementById('insights-total-icms').textContent = formatCurrency(totalIcms);
}

function renderTopProducts(salesData) {
    const listEl = document.getElementById('top-products-list');
    if (!listEl) return;

    if (salesData.length === 0) {
        listEl.innerHTML = `<p class="text-gray-500">Nenhuma venda no período.</p>`;
        return;
    }

    const productsSummary = salesData.reduce((acc, sale) => {
        const key = `${sale.productId}-${sale.productColor}`;
        if (!acc[key]) {
            acc[key] = {
                name: sale.productName,
                color: sale.productColor,
                quantity: 0,
                profit: 0,
            };
        }
        acc[key].quantity += sale.quantity || 0;
        acc[key].profit += sale.profit || 0;
        return acc;
    }, {});

    const sortedProducts = Object.values(productsSummary)
        .sort((a, b) => b.profit - a.profit);

    const medalColors = ['text-yellow-400', 'text-gray-400', 'text-orange-400'];

    const headerHTML = `
        <div class="flex items-center justify-between text-xs text-gray-400 mb-2 px-1">
            <span class="flex-grow pl-10">Produto</span>
            <div class="flex items-center gap-6 text-right flex-shrink-0">
                <span class="w-12 text-center">Qtd.</span>
                <span class="w-20 text-right">Lucro</span>
            </div>
        </div>
    `;

    const productsHTML = sortedProducts.map((product, index) => {
        const rank = index + 1;
        let rankIndicator = `<span class="font-bold w-6 text-center text-gray-500">${rank}.</span>`;

        if (rank <= 3) {
            rankIndicator = `<i class="fas fa-medal w-6 text-center ${medalColors[index]} text-lg"></i>`;
        }

        return `
        <div class="flex items-center justify-between text-sm gap-4 py-1">
            <div class="flex items-center gap-4 min-w-0">
                ${rankIndicator}
                <div class="flex-grow min-w-0">
                    <p class="font-semibold text-gray-200 truncate">${product.name}</p>
                    <p class="text-xs text-gray-400">${product.color}</p>
                </div>
            </div>
            <div class="flex items-center gap-6 text-right flex-shrink-0">
                <div class="w-12 text-center">
                    <p class="font-bold text-white">${product.quantity}</p>
                </div>
                <div class="w-20 text-right">
                    <p class="font-bold text-green-400">${formatCurrency(product.profit)}</p>
                </div>
            </div>
        </div>
        `;
    }).join('');

    listEl.innerHTML = headerHTML + productsHTML;
}

function setupCalendarToggle() {
    const header = document.getElementById('calendar-header');
    const icon = document.querySelector('#toggle-calendar-btn i');
    const calendarView = document.getElementById('monthly-calendar-view');

    if (!header || !icon || !calendarView) return;

    header.addEventListener('click', () => {
        calendarView.classList.toggle('hidden');
        icon.classList.toggle('rotate-180');
    });
}

function initInsightsFilters() {
    const filterBtn = document.getElementById('insights-filter-btn');
    const dropdown = document.getElementById('insights-filter-dropdown');
    const options = document.querySelectorAll('.insights-filter-option');
    const filterLabel = document.getElementById('insights-filter-label');
    const customDateRangeEl = document.getElementById('insights-custom-date-range');
    const applyCustomDateBtn = document.getElementById('insights-apply-custom-date');


    if (!filterBtn || !dropdown || !options.length) return;

    filterBtn.addEventListener('click', () => {
        dropdown.classList.toggle('hidden');
    });

    options.forEach(option => {
        option.addEventListener('click', (e) => {
            e.preventDefault();
            currentInsightsFilter = e.target.dataset.period;
            filterLabel.textContent = e.target.textContent;
            dropdown.classList.add('hidden');

            if (currentInsightsFilter === 'custom') {
                customDateRangeEl.classList.remove('hidden');
                customDateRangeEl.classList.add('flex');
            } else {
                customDateRangeEl.classList.add('hidden');
                customDateRangeEl.classList.remove('flex');
                applyInsightsFilter();
            }
        });
    });

    applyCustomDateBtn.addEventListener('click', applyInsightsFilter);


    // Ocultar dropdown ao clicar fora
    document.addEventListener('click', (e) => {
        if (!filterBtn.contains(e.target) && !dropdown.contains(e.target)) {
            dropdown.classList.add('hidden');
        }
    });
}


export function initInsights() {
    initInsightsFilters();
    applyInsightsFilter();
    setupCalendarToggle();
}
