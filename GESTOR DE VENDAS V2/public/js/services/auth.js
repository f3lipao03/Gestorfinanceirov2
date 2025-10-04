import { auth } from '../config/firebase.js';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

// A função initAuth recebe callbacks para conectar a autenticação ao resto do app.
export function initAuth(onLogin, onLogout) {
    onAuthStateChanged(auth, user => {
        if (user) {
            document.getElementById('auth-container').style.display = 'none';
            document.getElementById('app-container').style.display = 'block';
            document.getElementById('user-email').textContent = user.email;
            onLogin(user); // Chama o callback de login
        } else {
            document.getElementById('auth-container').style.display = 'flex';
            document.getElementById('app-container').style.display = 'none';
            onLogout(); // Chama o callback de logout
        }
    });

    document.getElementById('login-form').addEventListener('submit', async e => {
        e.preventDefault();
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;
        const errorEl = document.getElementById('login-error');
        try {
            await signInWithEmailAndPassword(auth, email, password);
            errorEl.classList.add('hidden');
        } catch (error) {
            errorEl.textContent = "Email ou senha inválidos.";
            errorEl.classList.remove('hidden');
        }
    });

    document.getElementById('register-form').addEventListener('submit', async e => {
        e.preventDefault();
        const email = document.getElementById('register-email').value;
        const password = document.getElementById('register-password').value;
        const errorEl = document.getElementById('register-error');
        try {
            await createUserWithEmailAndPassword(auth, email, password);
            errorEl.classList.add('hidden');
        } catch (error) {
            errorEl.textContent = error.message;
            errorEl.classList.remove('hidden');
        }
    });

    document.getElementById('logout-btn').addEventListener('click', () => signOut(auth));

    // Listeners para mostrar/esconder forms
    document.getElementById('show-register').addEventListener('click', () => {
        document.getElementById('login-form-container').classList.add('hidden');
        document.getElementById('register-form-container').classList.remove('hidden');
    });

    document.getElementById('show-login').addEventListener('click', () => {
        document.getElementById('register-form-container').classList.add('hidden');
        document.getElementById('login-form-container').classList.remove('hidden');
    });
}
