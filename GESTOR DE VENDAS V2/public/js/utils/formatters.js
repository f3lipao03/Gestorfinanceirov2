export function formatCurrency(value) {
    if (value === null || value === undefined) return 'R$ 0,00';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

export function formatDate(timestamp, format = 'short') {
    if (!timestamp) return 'N/A';

    let date;
    // Verifica se é um objeto Timestamp do Firestore
    if (timestamp.toDate) {
        date = timestamp.toDate();
    } else if (typeof timestamp === 'string' || typeof timestamp === 'number') {
        // Tenta criar um objeto Date a partir da string ou número
        date = new Date(timestamp);
    } else {
        // Se já for um objeto Date
        date = timestamp;
    }

    // Adiciona um ajuste para o fuso horário local se a data for uma string
    // sem informação de fuso horário.
    if(typeof timestamp === 'string' && !timestamp.includes('T')) {
        const offset = date.getTimezoneOffset();
        date = new Date(date.getTime() + (offset * 60 * 1000));
    }

    if (isNaN(date.getTime())) {
        return 'Data Inválida';
    }

    const optionsShort = { day: '2-digit', month: '2-digit', year: 'numeric' };
    const optionsLong = { day: '2-digit', month: 'long', year: 'numeric' };

    switch (format) {
        case 'short':
            return date.toLocaleDateString('pt-BR', optionsShort);
        case 'long':
            return date.toLocaleDateString('pt-BR', optionsLong);
        default:
            return date.toLocaleDateString('pt-BR', optionsShort);
    }
}
