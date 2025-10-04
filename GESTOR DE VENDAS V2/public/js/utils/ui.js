let toastCounter = 0;

export function showToast(message, type = 'success', duration = 4000) {
    const toastContainer = document.getElementById('toast-container');
    if (!toastContainer) return;

    const id = `toast-${toastCounter++}`;
    let bgColor, icon;

    switch (type) {
        case 'success':
            bgColor = 'bg-green-500';
            icon = 'fas fa-check-circle';
            break;
        case 'error':
            bgColor = 'bg-red-600';
            icon = 'fas fa-exclamation-circle';
            break;
        case 'warning':
            bgColor = 'bg-yellow-500';
            icon = 'fas fa-exclamation-triangle';
            break;
        default:
            bgColor = 'bg-gray-700';
            icon = 'fas fa-info-circle';
    }

    const toast = document.createElement('div');
    toast.id = id;
    toast.className = `toast flex items-center p-4 rounded-lg shadow-xl text-white ${bgColor}`;
    toast.innerHTML = `
        <i class="${icon} mr-3 text-xl"></i>
        <p class="text-sm font-semibold">${message}</p>
    `;

    toastContainer.appendChild(toast);

    setTimeout(() => {
        const currentToast = document.getElementById(id);
        if (currentToast) {
            currentToast.remove();
        }
    }, duration);
}

export function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        const backdrop = document.getElementById('modal-backdrop');
        modal.classList.add('flex');
        modal.classList.remove('hidden');
        if (backdrop) {
            backdrop.classList.remove('hidden');
        }
    }
}

export function closeModal() {
    const modals = document.querySelectorAll('.modal');
    modals.forEach(modal => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    });
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) {
        backdrop.classList.add('hidden');
    }
}

export function setupModalClosers() {
    document.querySelectorAll('.modal-cancel-btn').forEach(button => {
        button.addEventListener('click', () => {
            closeModal();
        });
    });
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) {
        backdrop.addEventListener('click', closeModal);
    }
}
