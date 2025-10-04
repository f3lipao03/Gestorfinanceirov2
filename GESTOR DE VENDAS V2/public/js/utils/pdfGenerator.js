import { formatCurrency, formatDate } from './formatters.js';

/**
 * Gera um PDF com layout corporativo moderno e adaptável.
 * @param {object} options - As opções para a geração do PDF.
 * @param {string} options.title - O título principal do documento.
 * @param {object} options.details - Detalhes específicos do documento.
 * @param {object} options.table - Dados da tabela.
 * @param {number} options.totalValue - O valor total para o rodapé da tabela.
 * @param {string} options.fileName - Nome do arquivo a ser salvo.
 * @param {object} userSettings - Configurações do usuário.
 */
export async function generatePDF(options, userSettings) {
    const { title, details, table, totalValue, fileName } = options;
    const companyInfo = userSettings || {};
    const { jsPDF } = window.jspdf;

    if (!table || !table.head) {
        console.error("Dados da tabela (table.head) não foram fornecidos para gerar o PDF.");
        return;
    }

    const doc = new jsPDF();
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 15;

    const getLogoBase64 = () => {
        return new Promise((resolve) => {
            if (!userSettings.logoUrl) {
                resolve(null);
                return;
            }
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                resolve(canvas.toDataURL('image/png'));
            };
            img.onerror = () => {
                console.error("Erro ao carregar a imagem da logo.");
                resolve(null);
            };
            img.src = userSettings.logoUrl;
        });
    };
    const logoBase64 = await getLogoBase64();

    const addHeaderAndFooter = (data) => {
        // --- CABEÇALHO ---
        if (logoBase64) {
            doc.addImage(logoBase64, 'PNG', margin, 15, 25, 25);
        }
        
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text(companyInfo.businessName || 'Meu Negócio', margin + 30, 22);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text(companyInfo.razaoSocial || '', margin + 30, 28);
        doc.text(`CNPJ: ${companyInfo.cnpj || ''}`, margin + 30, 33);
        doc.text(companyInfo.endereco || '', margin + 30, 38);
        doc.text(`Contato: ${companyInfo.contato || ''}`, margin + 30, 43);


        // --- RODAPÉ ---
        const pageCount = doc.internal.getNumberOfPages();
        doc.setFontSize(8);
        doc.setTextColor(156, 163, 175);
        doc.text(
            `Página ${data.pageNumber} de ${pageCount}`,
            pageW / 2,
            doc.internal.pageSize.getHeight() - 10,
            { align: 'center' }
        );
    };
    
    let startY = 60;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(17, 24, 39);
    doc.text(title, margin, startY);
    startY += 10;
    
    const totalRow = [
        {
            content: 'Total:',
            colSpan: table.head[0].length - 1,
            styles: { halign: 'right', fontStyle: 'bold', textColor: [100, 116, 139] }
        },
        {
            content: formatCurrency(totalValue || 0),
            styles: { halign: 'right', fontStyle: 'bold', textColor: [100, 116, 139] }
        }
    ];

    doc.autoTable({
        head: table.head,
        body: table.body,
        foot: totalValue ? [totalRow] : [],
        startY: startY,
        theme: 'striped',
        styles: { font: 'helvetica', fontSize: 10, cellPadding: 3 },
        headStyles: { fillColor: [49, 46, 129], textColor: 255, fontStyle: 'bold' },
        footStyles: { fillColor: [241, 245, 249], lineWidth: 0.2, lineColor: [203, 213, 225] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        didDrawPage: addHeaderAndFooter,
        margin: { top: 50 }
    });

    doc.save(fileName);
}
