// Sistema de Evaluación de Auxiliares de Laboratorio
// Usuarios y roles. Las contraseñas viven en Firebase Authentication:
// el correo interno de cada cuenta se deriva del registro y el usuario nunca lo ve.

const FIREBASE_EMAIL_DOMAIN = 'scorelab-app.web.app';

const USUARIOS = [
    { usuario: "74265A", nombre: "Valencia Villca Linda Helen", rol: "Auxiliar" },
    { usuario: "672709", nombre: "Ochoa Cardozo Juan Saul", rol: "Administrativo" },
    { usuario: "673535", nombre: "Veizaga Justiniano Gonzalo Joaquin", rol: "Auxiliar" },
    { usuario: "706301", nombre: "Leigue Mecacho Lucas Leonardo", rol: "Auxiliar" },
    { usuario: "727490", nombre: "Mejia Lazarte Christian Emanuel", rol: "Auxiliar" },
    { usuario: "705569", nombre: "Fuentes Suarez Diego Andy", rol: "Auxiliar" },
    { usuario: "733295", nombre: "Ajhuacho Calizaya Annel Nagely", rol: "Auxiliar" },
    { usuario: "757445", nombre: "Antezana Piedra Wilber", rol: "Auxiliar" },
    { usuario: "730857", nombre: "Ruiz Diaz Carlos Sebastian", rol: "Auxiliar" },
    { usuario: "728542", nombre: "Jaldin Huanca Raiban", rol: "Auxiliar" },
    { usuario: "599726", nombre: "Choque Ortiz Jhony", rol: "Administrativo" },
    { usuario: "600147", nombre: "Morales Veizaga Sabrina Isabel", rol: "Administrativo" },
    { usuario: "ADMIN", nombre: "ADMIN", rol: "Administrador / Jefe de Laboratorio" }
];

function emailFirebasePara(usuario) {
    return String(usuario == null ? '' : usuario).trim().toLowerCase() + '@' + FIREBASE_EMAIL_DOMAIN;
}

function passwordFirebase(password) {
    const p = String(password == null ? '' : password).trim().toUpperCase();
    // Firebase exige mínimo 6 caracteres. A las contraseñas cortas se les agrega
    // un sufijo interno invisible para el usuario (ej. RUDDY -> RUDDY2026).
    return p.length >= 6 ? p : p + '2026';
}

function registroDesdeEmail(email) {
    return String(email == null ? '' : email).split('@')[0].toUpperCase();
}

document.addEventListener('DOMContentLoaded', function() {
    // Las evaluaciones se cargan únicamente desde Firestore al iniciar sesión.
    const loginScreen = document.getElementById('loginScreen');
    const evaluationPanel = document.getElementById('evaluationPanel');
    const adminDashboard = document.getElementById('adminDashboard');
    const loginForm = document.getElementById('loginForm');
    const loginError = document.getElementById('loginError');
    const logoutBtn = document.getElementById('logoutBtn');
    const logoutBtnAdmin = document.getElementById('logoutBtnAdmin');
    const userWelcome = document.getElementById('userWelcome');
    const adminWelcome = document.getElementById('adminWelcome');
    
    const themeToggleAdmin = document.getElementById('themeToggleAdmin');
    const themeToggleEval = document.getElementById('themeToggleEval');
    const themeIconAdmin = document.getElementById('themeIconAdmin');
    const themeIconEval = document.getElementById('themeIconEval');

    const fbAuth = window.fbAuth || null;
    const fbDb = window.fbDb || null;

    // Modal personalizado (reemplazo de alert nativo)
    const appModal = document.getElementById('appModal');
    const appModalMessage = document.getElementById('appModalMessage');
    const appModalOk = document.getElementById('appModalOk');
    const appModalDialog = appModal ? appModal.querySelector('.app-modal-dialog') : null;
    let appModalLastFocus = null;
    let appModalOnClose = null;
    function hideAppModal() {
        if (!appModal) return;
        appModal.classList.remove('is-open');
        appModal.setAttribute('aria-hidden', 'true');
        const done = function() {
            if (appModalOnClose) { try { appModalOnClose(); } catch (e) {} }
            appModalOnClose = null;
            if (appModalLastFocus && typeof appModalLastFocus.focus === 'function') {
                try { appModalLastFocus.focus(); } catch (e) {}
            }
            appModalLastFocus = null;
        };
        if (appModalDialog) {
            appModalDialog.addEventListener('transitionend', function handler() {
                appModalDialog.removeEventListener('transitionend', handler);
                if (!appModal.classList.contains('is-open')) done();
            });
        } else {
            setTimeout(done, 240);
        }
    }
    function showAppModal(message, options) {
        options = options || {};
        if (!appModal || !appModalMessage) {
            // Fallback seguro si el modal no está disponible
            window.alert(message);
            if (options.onClose) options.onClose();
            return;
        }
        appModalLastFocus = document.activeElement;
        appModalOnClose = options.onClose || null;
        appModalMessage.textContent = String(message == null ? '' : message);
        appModal.setAttribute('aria-hidden', 'false');
        requestAnimationFrame(function() {
            appModal.classList.add('is-open');
            if (appModalOk) appModalOk.focus();
        });
    }
    if (appModalOk) appModalOk.addEventListener('click', hideAppModal);
    if (appModal) {
        appModal.addEventListener('click', function(e) {
            if (e.target === appModal) hideAppModal();
        });
    }
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && appModal && appModal.classList.contains('is-open')) {
            e.preventDefault();
            hideAppModal();
        }
    });
    
    const auxiliarSelect = document.getElementById('auxiliarSelect');
    const auxiliarInput = document.getElementById('auxiliarInput');
    const auxiliarToggle = document.getElementById('auxiliarToggle');
    const auxiliarList = document.getElementById('auxiliarList');
    const auxiliarOptions = document.querySelectorAll('.auxiliar-option');
    const puntajeGlobal = document.getElementById('puntajeGlobal');
    const guardarBtn = document.getElementById('guardarBtn');
    
    const radioButtons = document.querySelectorAll('input[type="radio"]');
    
    let currentUser = null;
    let auxiliarSeleccionadoConfirmado = '';
    
    if (auxiliarToggle && auxiliarList) {
        auxiliarToggle.addEventListener('click', function(e) {
            e.stopPropagation();
            auxiliarList.classList.toggle('hidden');
        });
    }
    
    if (auxiliarInput && auxiliarList) {
        auxiliarInput.addEventListener('input', function() {
            const filter = this.value.toLowerCase();
            auxiliarList.classList.remove('hidden');
            auxiliarOptions.forEach(opt => {
                const text = opt.textContent.toLowerCase();
                if (text.includes(filter)) {
                    opt.classList.remove('hidden');
                } else {
                    opt.classList.add('hidden');
                }
            });
            if (auxiliarSelect && this.value !== auxiliarSelect.value) {
                const exact = Array.from(auxiliarOptions).find(o => o.getAttribute('data-value') === this.value && o.getAttribute('aria-disabled') !== 'true' && !o.classList.contains('disabled-option'));
                if (exact) {
                    auxiliarSelect.value = exact.getAttribute('data-value');
                } else {
                    auxiliarSelect.value = '';
                }
                actualizarEstadoEvaluacion();
            }
        });
        auxiliarInput.addEventListener('blur', function() {
            setTimeout(() => {
                if (auxiliarSelect && !auxiliarSelect.value && auxiliarSeleccionadoConfirmado) {
                    auxiliarInput.value = auxiliarSeleccionadoConfirmado;
                    auxiliarSelect.value = auxiliarSeleccionadoConfirmado;
                    actualizarEstadoEvaluacion();
                }
            }, 150);
        });
    }
    
    function actualizarEstadoEvaluacion() {
        const seleccionado = auxiliarSelect && auxiliarSelect.value && auxiliarSelect.value.trim() !== '';
        if (seleccionado) {
            auxiliarSeleccionadoConfirmado = auxiliarSelect.value;
        } else if (!auxiliarSelect || !auxiliarSelect.value) {
            auxiliarSeleccionadoConfirmado = '';
        }
        if (seleccionarAuxiliarAviso) seleccionarAuxiliarAviso.classList.toggle('hidden', !!seleccionado);
        if (evaluacionAreasContainer) {
            evaluacionAreasContainer.classList.toggle('opacity-50', !seleccionado);
            evaluacionAreasContainer.classList.toggle('pointer-events-none', !seleccionado);
            evaluacionAreasContainer.classList.toggle('select-none', !seleccionado);
        }
        if (evaluandoA) {
            evaluandoA.textContent = seleccionado ? ('Evaluando a: ' + auxiliarSelect.value) : '';
        }
    }
    
    auxiliarOptions.forEach(opt => {
        opt.addEventListener('click', function() {
            if (this.getAttribute('aria-disabled') === 'true' || this.classList.contains('disabled-option')) return;
            const val = this.getAttribute('data-value');
            if (auxiliarInput) auxiliarInput.value = val;
            if (auxiliarSelect) auxiliarSelect.value = val;
            if (auxiliarList) auxiliarList.classList.add('hidden');
            calcularPuntaje();
            actualizarEstadoEvaluacion();
        });
    });
    
    document.addEventListener('click', function(e) {
        const dropdown = document.getElementById('auxiliarDropdown');
        if (dropdown && !dropdown.contains(e.target)) {
            if (auxiliarList) auxiliarList.classList.add('hidden');
        }
    });
    
    function setTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('theme', theme);
        if (themeIconAdmin) {
            themeIconAdmin.innerHTML = theme === 'light' 
                ? '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"></path>'
                : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"></path>';
        }
        if (themeIconEval) {
            themeIconEval.innerHTML = theme === 'light'
                ? '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"></path>'
                : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"></path>';
        }
        if (typeof actualizarProgresoAreas === 'function') actualizarProgresoAreas();
    }
    
    const savedTheme = localStorage.getItem('theme') || 'dark';
    setTheme(savedTheme);
    
    if (themeToggleAdmin) {
        themeToggleAdmin.addEventListener('click', function() {
            const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
            setTheme(currentTheme === 'dark' ? 'light' : 'dark');
        });
    }
    
    if (themeToggleEval) {
        themeToggleEval.addEventListener('click', function() {
            const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
            setTheme(currentTheme === 'dark' ? 'light' : 'dark');
        });
    }
    
    function filtrarAutoEvaluacion(nombreUsuario) {
        const evaluaciones = getEvaluaciones();
        const evaluadosPorUsuario = new Set(
            evaluaciones
                .filter(ev => (ev.evaluador || '').trim() === (nombreUsuario || '').trim())
                .map(ev => (ev.evaluado || '').trim())
                .filter(Boolean)
        );
        auxiliarOptions.forEach(opt => {
            const val = opt.getAttribute('data-value') || '';
            const esYo = val === nombreUsuario;
            const yaEvaluado = evaluadosPorUsuario.has(val);
            opt.classList.remove('disabled-option', 'opacity-50', 'cursor-not-allowed', 'pointer-events-none');
            opt.style.pointerEvents = '';
            opt.style.color = '';
            opt.removeAttribute('aria-disabled');
            if (yaEvaluado) {
                opt.textContent = esYo ? (val + ' (Yo) [Evaluado]') : (val + ' [Evaluado]');
                opt.classList.add('disabled-option', 'opacity-50', 'cursor-not-allowed');
                opt.style.pointerEvents = 'none';
                opt.style.color = 'var(--text-muted)';
                opt.setAttribute('aria-disabled', 'true');
            } else if (esYo) {
                opt.textContent = val + ' (Yo)';
            } else {
                opt.textContent = val;
            }
        });
    }
    
    function mostrarErrorLogin(mensaje) {
        if (!loginError) return;
        loginError.textContent = mensaje;
        loginError.classList.remove('hidden');
    }

    function mensajeErrorAuth(error) {
        const code = error && error.code ? error.code : '';
        switch (code) {
            case 'auth/wrong-password':
            case 'auth/invalid-credential':
            case 'auth/user-not-found':
                return 'Usuario / Registro o contraseña incorrectos';
            case 'auth/too-many-requests':
                return 'Demasiados intentos. Espere unos minutos e intente de nuevo.';
            case 'auth/network-request-failed':
                return 'Sin conexión. Verifique su internet e intente de nuevo.';
            case 'auth/configuration-not-found':
            case 'auth/operation-not-allowed':
                return 'El inicio de sesión con Firebase aún no está habilitado.';
            default:
                return 'No se pudo iniciar sesión. Intente de nuevo.';
        }
    }

    function entrarComo(user) {
        if (!user) return;
        if (currentUser && currentUser.usuario === user.usuario) {
            iniciarSyncEvaluaciones();
            return;
        }
        currentUser = user;
        if (loginError) loginError.classList.add('hidden');

        if (user.usuario === "ADMIN" && user.rol === "Administrador / Jefe de Laboratorio") {
            if (loginScreen) loginScreen.classList.add('hidden');
            if (evaluationPanel) evaluationPanel.classList.add('hidden');
            if (adminDashboard) adminDashboard.classList.remove('hidden');
            if (adminWelcome) adminWelcome.textContent = "Ing. Ruddy Choque Churata (Jefe de Laboratorio de Sistemas y Redes)";
            showAdminSection('inicio');
        } else {
            if (loginScreen) loginScreen.classList.add('hidden');
            if (adminDashboard) adminDashboard.classList.add('hidden');
            if (evaluationPanel) evaluationPanel.classList.remove('hidden');
            if (userWelcome) userWelcome.textContent = user.nombre + " (" + user.rol + ")";
            filtrarAutoEvaluacion(user.nombre);
        }

        if (loginForm) loginForm.reset();
        iniciarSyncEvaluaciones();
    }

    function volverAlLogin() {
        detenerSyncEvaluaciones();
        currentUser = null;
        if (evaluationPanel) evaluationPanel.classList.add('hidden');
        if (adminDashboard) adminDashboard.classList.add('hidden');
        if (loginScreen) loginScreen.classList.remove('hidden');
        if (userWelcome) userWelcome.textContent = '';
        if (adminWelcome) adminWelcome.textContent = '';
        if (auxiliarInput) auxiliarInput.value = '';
        if (auxiliarSelect) auxiliarSelect.value = '';
        auxiliarOptions.forEach(opt => {
            const val = opt.getAttribute('data-value');
            opt.classList.remove('disabled-option', 'opacity-50', 'cursor-not-allowed', 'pointer-events-none');
            opt.style.pointerEvents = '';
            opt.style.color = '';
            opt.removeAttribute('aria-disabled');
            opt.textContent = val;
        });
        if (auxiliarList) auxiliarList.classList.add('hidden');
        limpiarEvaluacion();
    }

    async function cerrarSesion() {
        try {
            if (fbAuth) await fbAuth.signOut();
        } catch (error) {
            console.error('Cerrar sesión:', error);
        }
        volverAlLogin();
    }

    if (loginForm) {
        loginForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            const usuarioInput = document.getElementById('usuario');
            const passwordInput = document.getElementById('password');
            const usuario = usuarioInput.value.trim().toUpperCase();
            const password = passwordInput.value.trim().toUpperCase();
            const user = USUARIOS.find(u => u.usuario.toUpperCase() === usuario);

            if (!user) {
                mostrarErrorLogin('Usuario / Registro o contraseña incorrectos');
                return;
            }
            if (!fbAuth) {
                mostrarErrorLogin('Firebase no está disponible. Verifique su conexión.');
                return;
            }

            const submitBtn = loginForm.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.disabled = true;
            try {
                await fbAuth.signInWithEmailAndPassword(
                    emailFirebasePara(usuario),
                    passwordFirebase(password)
                );
                entrarComo(user);
            } catch (error) {
                console.error('Inicio de sesión:', error);
                mostrarErrorLogin(mensajeErrorAuth(error));
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        });
    }

    // Restaura la sesión de Firebase al recargar la página.
    if (fbAuth) {
        fbAuth.languageCode = 'es';
        fbAuth.onAuthStateChanged(function(fbUser) {
            if (!fbUser) {
                if (currentUser) volverAlLogin();
                return;
            }
            if (currentUser) return;
            const user = USUARIOS.find(u => u.usuario.toUpperCase() === registroDesdeEmail(fbUser.email));
            if (user) {
                entrarComo(user);
            } else {
                fbAuth.signOut();
            }
        });
    }
    
    if (logoutBtn) logoutBtn.addEventListener('click', cerrarSesion);
    if (logoutBtnAdmin) logoutBtnAdmin.addEventListener('click', cerrarSesion);
    
    const navInicio = document.getElementById('navInicio');
    const navEvaluados = document.getElementById('navEvaluados');
    const navProgreso = document.getElementById('navProgreso');
    const navReportes = document.getElementById('navReportes');
    const navUsuarios = document.getElementById('navUsuarios');
    const navPreguntas = document.getElementById('navPreguntas');
    const adminInicioSection = document.getElementById('adminInicioSection');
    const adminEvaluadosSection = document.getElementById('adminEvaluadosSection');
    const adminProgresoSection = document.getElementById('adminProgresoSection');
    const adminReportesSection = document.getElementById('adminReportesSection');
    const adminUsuariosSection = document.getElementById('adminUsuariosSection');
    const adminPreguntasSection = document.getElementById('adminPreguntasSection');
    const adminTitle = document.getElementById('adminTitle');
    const totalAuxiliaresCard = document.getElementById('totalAuxiliaresCard');
    const evaluadosCard = document.getElementById('evaluadosCard');
    const promedioGeneralCard = document.getElementById('promedioGeneralCard');
    const evaluadosTableBody = document.getElementById('evaluadosTableBody');
    const evaluadosCount = document.getElementById('evaluadosCount');
    const promedioGeneralGlobal = document.getElementById('promedioGeneralGlobal');
    const consolidadosTableBody = document.getElementById('consolidadosTableBody');
    const reportesTableBody = document.getElementById('reportesTableBody');
    const reporteGlobalAuxiliarSelect = document.getElementById('reporteGlobalAuxiliarSelect');
    const reporteGlobalMatrizContainer = document.getElementById('reporteGlobalMatrizContainer');
    const reportePreguntasContainer = document.getElementById('reportePreguntasContainer');
    const reportePreguntasAuxiliarSelect = document.getElementById('reportePreguntasAuxiliarSelect');
    const filtroEvaluadoSelect = document.getElementById('filtroEvaluadoSelect');
    const filtroEvaluadorSelect = document.getElementById('filtroEvaluadorSelect');
    const filtroEvaluadosSearch = document.getElementById('filtroEvaluadosSearch');
    const auxiliaresTableBody = document.getElementById('auxiliaresTableBody');
    const progresoEvaluadoresContainer = document.getElementById('progresoEvaluadoresContainer');
    const seleccionarAuxiliarAviso = document.getElementById('seleccionarAuxiliarAviso');
    let reporteGlobalAuxiliarSeleccionado = '';
    let reportePreguntasAuxiliarSeleccionado = '';
    let filtroEvaluadoValor = '';
    let filtroEvaluadorValor = '';
    let filtroEvaluadosTexto = '';
    const evaluacionAreasContainer = document.getElementById('evaluacionAreasContainer');
    const evaluandoA = document.getElementById('evaluandoA');
    
    function showAdminSection(section) {
        [navInicio, navEvaluados, navProgreso, navReportes, navPreguntas, navUsuarios].forEach(n => n && n.classList.remove('active'));
        [adminInicioSection, adminEvaluadosSection, adminProgresoSection, adminReportesSection, adminPreguntasSection, adminUsuariosSection].forEach(s => s && s.classList.add('hidden'));
        if (section === 'inicio') {
            if (navInicio) navInicio.classList.add('active');
            if (adminInicioSection) adminInicioSection.classList.remove('hidden');
            if (adminTitle) adminTitle.textContent = 'Laboratorio de Sistemas y Redes';
        } else if (section === 'evaluados') {
            if (navEvaluados) navEvaluados.classList.add('active');
            if (adminEvaluadosSection) adminEvaluadosSection.classList.remove('hidden');
            if (adminTitle) adminTitle.textContent = 'Evaluados';
        } else if (section === 'progreso') {
            if (navProgreso) navProgreso.classList.add('active');
            if (adminProgresoSection) adminProgresoSection.classList.remove('hidden');
            if (adminTitle) adminTitle.textContent = 'Progreso de Evaluadores';
        } else if (section === 'reportes') {
            if (navReportes) navReportes.classList.add('active');
            if (adminReportesSection) adminReportesSection.classList.remove('hidden');
            if (adminTitle) adminTitle.textContent = 'Matriz de Evaluaciones';
        } else if (section === 'preguntas') {
            if (navPreguntas) navPreguntas.classList.add('active');
            if (adminPreguntasSection) adminPreguntasSection.classList.remove('hidden');
            if (adminTitle) adminTitle.textContent = 'Desglose por Auxiliar';
        } else if (section === 'auxiliares') {
            if (navUsuarios) navUsuarios.classList.add('active');
            if (adminUsuariosSection) adminUsuariosSection.classList.remove('hidden');
            if (adminTitle) adminTitle.textContent = 'Total Auxiliares';
        }
    }
    
    if (navInicio) navInicio.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('inicio'); });
    if (navEvaluados) navEvaluados.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('evaluados'); });
    if (navProgreso) navProgreso.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('progreso'); });
    if (navReportes) navReportes.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('reportes'); });
    if (navPreguntas) navPreguntas.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('preguntas'); });
    if (navUsuarios) navUsuarios.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('auxiliares'); });
    if (totalAuxiliaresCard) totalAuxiliaresCard.addEventListener('click', function() { showAdminSection('auxiliares'); });
    if (evaluadosCard) evaluadosCard.addEventListener('click', function() { showAdminSection('evaluados'); });
    if (promedioGeneralCard) promedioGeneralCard.addEventListener('click', function() { showAdminSection('reportes'); });
    
    function actualizarProgresoAreas() {
        for (let i = 1; i <= 5; i++) {
            const area = 'p' + i;
            let answered = 0;
            let suma = 0;
            for (let j = 1; j <= 5; j++) {
                const input = document.querySelector('input.question-score[name="' + area + '_' + j + '"]');
                if (input && input.value && input.value !== '') {
                    answered++;
                    suma += parseInt(input.value, 10);
                }
            }
            const promedioArea = answered > 0 ? (suma / answered) : 0;
            const textEl = document.querySelector('.area-progress-text[data-area="' + area + '"]');
            if (textEl) textEl.textContent = answered + ' de 5';
            const scoreEl = document.querySelector('.area-score-badge[data-area="' + area + '"]');
            if (scoreEl) scoreEl.textContent = 'Promedio: ' + promedioArea.toFixed(1) + ' / 5.0';
            const isDark = (document.documentElement.getAttribute('data-theme') || 'dark') !== 'light';
            const blocks = document.querySelectorAll('.area-progress-block[data-area="' + area + '"]');
            blocks.forEach(block => {
                const idx = parseInt(block.getAttribute('data-index') || '0', 10);
                if (idx <= answered) {
                    block.style.background = '#dc2626';
                    block.style.borderColor = isDark ? '#ef4444' : '#dc2626';
                    block.style.boxShadow = isDark ? '0 0 0 1px rgba(239,68,68,0.15) inset' : 'none';
                } else {
                    block.style.background = isDark ? 'rgba(255,255,255,0.06)' : 'transparent';
                    block.style.borderColor = isDark ? 'rgba(255,255,255,0.35)' : 'var(--border-color)';
                    block.style.boxShadow = 'none';
                }
            });
            const msgEl = document.querySelector('.area-validation-msg[data-area="' + area + '"]');
            if (msgEl) {
                if (answered === 5) {
                    msgEl.textContent = 'Área completa.';
                    msgEl.className = 'area-validation-msg text-xs mb-3 text-emerald-500';
                } else {
                    const faltan = 5 - answered;
                    msgEl.textContent = faltan === 1 ? 'Falta 1 pregunta por responder en esta área.' : 'Faltan ' + faltan + ' preguntas por responder en esta área.';
                    msgEl.className = 'area-validation-msg text-xs mb-3 text-amber-500';
                }
            }
        }
    }

    function calcularPuntaje() {
        if (!puntajeGlobal) return;
        let totalPuntos = 0;
        let criteriosCalificados = 0;
        const questionScores = document.querySelectorAll('.question-score');
        questionScores.forEach(input => {
            if (input.value && input.value !== '') {
                totalPuntos += parseInt(input.value);
                criteriosCalificados++;
            }
        });
        if (criteriosCalificados === 0) {
            puntajeGlobal.textContent = '0.0';
            return;
        }
        const promedio = totalPuntos / criteriosCalificados;
        puntajeGlobal.textContent = promedio.toFixed(2);
    }
    
    document.querySelectorAll('.question-dropdown-btn').forEach(btn => {
        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            const menu = this.nextElementSibling;
            if (menu && menu.classList.contains('question-dropdown-menu')) {
                document.querySelectorAll('.question-dropdown-menu').forEach(m => {
                    if (m !== menu) m.classList.add('hidden');
                });
                menu.classList.toggle('hidden');
            }
        });
    });
    
    document.querySelectorAll('.question-dropdown-option').forEach(opt => {
        opt.addEventListener('click', function(e) {
            e.stopPropagation();
            const menu = this.closest('.question-dropdown-menu');
            const btn = menu.previousElementSibling;
            const input = menu.nextElementSibling;
            const textSpan = btn.querySelector('.question-dropdown-text');
            if (textSpan) textSpan.textContent = this.textContent;
            let areaKey = null;
            let wasEmpty = false;
            if (input && input.classList.contains('question-score')) {
                wasEmpty = !input.value || input.value === '';
                input.value = this.getAttribute('data-value');
                if (input.name) areaKey = String(input.name).split('_')[0];
            }
            if (menu) menu.classList.add('hidden');
            calcularPuntaje();
            actualizarProgresoAreas();
            // Contracción automática al completar las 5/5 preguntas del área
            if (areaKey && wasEmpty) {
                let answered = 0;
                for (let j = 1; j <= 5; j++) {
                    const inp = document.querySelector('input.question-score[name="' + areaKey + '_' + j + '"]');
                    if (inp && inp.value && inp.value !== '') answered++;
                }
                if (answered === 5) {
                    const section = document.querySelector('.competencia-section[data-section="' + areaKey + '"]');
                    if (section) {
                        const content = section.querySelector('.competencia-content');
                        const arrow = section.querySelector('.competencia-arrow');
                        if (content && !content.classList.contains('hidden')) {
                            content.classList.add('hidden');
                            if (arrow) arrow.style.transform = 'rotate(-90deg)';
                        }
                    }
                }
            }
        });
    });
    
    document.addEventListener('click', function(e) {
        if (!e.target.closest('.question-dropdown-btn') && !e.target.closest('.question-dropdown-menu')) {
            document.querySelectorAll('.question-dropdown-menu').forEach(m => m.classList.add('hidden'));
        }
    });
    
    if (auxiliarSelect) auxiliarSelect.addEventListener('change', calcularPuntaje);
    
    const competenciaHeaders = document.querySelectorAll('.competencia-header');
    competenciaHeaders.forEach(header => {
        header.addEventListener('click', function() {
            const section = this.closest('.competencia-section');
            if (!section) return;
            const content = section.querySelector('.competencia-content');
            const arrow = section.querySelector('.competencia-arrow');
            if (content.classList.contains('hidden')) {
                content.classList.remove('hidden');
                if (arrow) arrow.style.transform = 'rotate(0deg)';
            } else {
                content.classList.add('hidden');
                if (arrow) arrow.style.transform = 'rotate(-90deg)';
            }
        });
    });
    
    // ============================================================
    // Capa de datos: Firestore (única fuente de verdad)
    // ============================================================
    let evaluacionesCache = [];
    let syncEvaluacionesActiva = false;
    let unsubscribeEvaluaciones = null;

    function getEvaluaciones() {
        return evaluacionesCache;
    }

    function evaluacionAFirestore(registro, uid) {
        return {
            evaluado: registro.evaluado || '',
            evaluador: registro.evaluador || '',
            promedio: Number(registro.promedio) || 0,
            fecha: registro.fecha || new Date().toISOString(),
            areas: registro.areas || {},
            respuestas: registro.respuestas || {},
            evaluadorUid: uid || null,
            creadoEn: firebase.firestore.FieldValue.serverTimestamp()
        };
    }

    function iniciarSyncEvaluaciones() {
        if (!fbDb || syncEvaluacionesActiva) return;
        syncEvaluacionesActiva = true;
        evaluacionesCache = [];
        unsubscribeEvaluaciones = fbDb.collection('evaluaciones').onSnapshot(function(snapshot) {
            evaluacionesCache = snapshot.docs.map(function(doc) {
                return Object.assign({ id: doc.id }, doc.data());
            });
            renderEvaluados();
            if (currentUser) filtrarAutoEvaluacion(currentUser.nombre);
        }, function(error) {
            console.error('Firestore onSnapshot:', error);
            showAppModal('No se pudieron cargar las evaluaciones desde la nube.\n\n' + (error && error.message ? error.message : ''));
        });
    }

    function detenerSyncEvaluaciones() {
        if (unsubscribeEvaluaciones) {
            try { unsubscribeEvaluaciones(); } catch (e) {}
            unsubscribeEvaluaciones = null;
        }
        syncEvaluacionesActiva = false;
        evaluacionesCache = [];
    }
    
    const AUXILIARES_ROSTER = USUARIOS
        .filter(u => u.usuario !== 'ADMIN')
        .map(u => ({ nombre: u.nombre, registro: u.usuario, rol: u.rol }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));

    const PRIMER_NOMBRE_EVALUADOR = {
        "Ajhuacho Calizaya Annel Nagely": "Annel",
        "Antezana Piedra Wilber": "Wilber",
        "Choque Ortiz Jhony": "Jhony",
        "Fuentes Suarez Diego Andy": "Diego",
        "Jaldin Huanca Raiban": "Raiban",
        "Leigue Mecacho Lucas Leonardo": "Lucas",
        "Mejia Lazarte Christian Emanuel": "Christian",
        "Morales Veizaga Sabrina Isabel": "Sabrina",
        "Ochoa Cardozo Juan Saul": "Juan",
        "Ruiz Diaz Carlos Sebastian": "Carlos",
        "Valencia Villca Linda Helen": "Linda",
        "Veizaga Justiniano Gonzalo Joaquin": "Gonzalo"
    };
    function primerNombreEvaluador(nombre) {
        const n = (nombre || '').trim();
        if (PRIMER_NOMBRE_EVALUADOR[n]) return PRIMER_NOMBRE_EVALUADOR[n];
        const parts = n.split(/\s+/).filter(Boolean);
        return parts.length ? parts[0] : n;
    }

    function poblarReportePreguntasSelector() {
        if (!reportePreguntasAuxiliarSelect) return;
        const actual = reportePreguntasAuxiliarSeleccionado || reportePreguntasAuxiliarSelect.value || '';
        reportePreguntasAuxiliarSelect.innerHTML = '<option value="">Seleccione un auxiliar...</option>' +
            AUXILIARES_ROSTER.map(aux => `<option value="${aux.nombre}">${aux.nombre} (${aux.rol})</option>`).join('');
        if (actual && AUXILIARES_ROSTER.some(a => a.nombre === actual)) {
            reportePreguntasAuxiliarSelect.value = actual;
            reportePreguntasAuxiliarSeleccionado = actual;
        } else {
            reportePreguntasAuxiliarSelect.value = '';
            reportePreguntasAuxiliarSeleccionado = '';
        }
    }
    if (reportePreguntasAuxiliarSelect) {
        reportePreguntasAuxiliarSelect.addEventListener('change', function() {
            reportePreguntasAuxiliarSeleccionado = this.value || '';
            renderReportePreguntas();
        });
    }
    poblarReportePreguntasSelector();

    function poblarSelectorReporteGlobal() {
        if (!reporteGlobalAuxiliarSelect) return;
        const actual = reporteGlobalAuxiliarSeleccionado || reporteGlobalAuxiliarSelect.value || '';
        reporteGlobalAuxiliarSelect.innerHTML = '<option value="">Seleccione un auxiliar evaluado...</option>' +
            AUXILIARES_ROSTER.map(aux => `<option value="${aux.nombre}">${aux.nombre}</option>`).join('');
        if (actual && AUXILIARES_ROSTER.some(a => a.nombre === actual)) {
            reporteGlobalAuxiliarSelect.value = actual;
            reporteGlobalAuxiliarSeleccionado = actual;
        } else {
            reporteGlobalAuxiliarSelect.value = '';
            reporteGlobalAuxiliarSeleccionado = '';
        }
    }
    if (reporteGlobalAuxiliarSelect) {
        reporteGlobalAuxiliarSelect.addEventListener('change', function() {
            reporteGlobalAuxiliarSeleccionado = this.value || '';
            renderReporteGlobalMatriz();
        });
    }
    poblarSelectorReporteGlobal();

    function renderReporteGlobalMatriz(evaluaciones) {
        if (!reporteGlobalMatrizContainer) return;
        const evals = Array.isArray(evaluaciones) ? evaluaciones : getEvaluaciones();
        const catalogo = obtenerCatalogoPreguntas();
        const seleccionado = (reporteGlobalAuxiliarSeleccionado || (reporteGlobalAuxiliarSelect ? reporteGlobalAuxiliarSelect.value : '') || '').trim();
        const evaluadores = AUXILIARES_ROSTER.slice(); // 12 auxiliares (columnas)

        // Mapa evaluadorNombre -> respuestas para el auxiliar evaluado seleccionado
        const porEvaluador = {};
        if (seleccionado) {
            evals.forEach(ev => {
                if ((ev.evaluado || '').trim() !== seleccionado) return;
                const evor = (ev.evaluador || '').trim();
                if (!evor) return;
                if (ev.respuestas && typeof ev.respuestas === 'object') {
                    porEvaluador[evor] = ev.respuestas; // última encontrada prevalece si duplicado
                }
            });
        }

        const evalColStyle = 'width:56px; min-width:56px; max-width:56px;';
        const thEval = evaluadores.map(aux => {
            const pn = primerNombreEvaluador(aux.nombre);
            return `<th class="text-center text-primary font-medium py-2 px-1 text-xs whitespace-nowrap" style="${evalColStyle}" title="${aux.nombre}">${pn}</th>`;
        }).join('');

        let bodyHtml = '';
        catalogo.forEach((area, ai) => {
            const colSpan = evaluadores.length + 2;
            bodyHtml += `<tr><td colspan="${colSpan}" class="py-2 px-3 font-semibold text-red-600 text-sm" style="background: var(--bg-secondary); border-top: 1px solid var(--border-color); border-bottom: 1px solid var(--border-color);">${area.titulo}</td></tr>`;
            area.items.forEach((item, idx) => {
                const textoLimpio = String(item.texto || '').replace(/^\s*\d+\.\s*/, '');
                const celdas = evaluadores.map(aux => {
                    const resp = porEvaluador[aux.nombre];
                    let val = 0;
                    if (resp && Object.prototype.hasOwnProperty.call(resp, item.id)) {
                        const n = parseInt(resp[item.id], 10);
                        val = (isFinite(n) && n >= 1 && n <= 5) ? n : 0;
                    }
                    const cls = val === 0 ? 'text-muted' : 'text-primary font-semibold';
                    return `<td class="text-center ${cls} py-1.5 px-1 text-sm" style="${evalColStyle}">${val}</td>`;
                }).join('');
                bodyHtml += `<tr class="border-b" style="border-color: var(--border-color);">` +
                    `<td class="text-center text-secondary py-1.5 px-1 text-sm" style="width:36px; min-width:36px; max-width:36px;">${idx + 1}</td>` +
                    `<td class="text-primary py-1.5 px-2 text-sm" style="min-width:180px; max-width:420px; word-break: break-word;">${textoLimpio}</td>` +
                    celdas +
                `</tr>`;
            });
        });

        const info = seleccionado
            ? `<p class="text-sm text-secondary mb-3">Matriz para: <span class="text-primary font-medium">De: ${seleccionado}</span></p>`
            : `<p class="text-sm text-secondary mb-3">Seleccione un auxiliar evaluado para visualizar la matriz (valores en 0 por defecto).</p>`;

        reporteGlobalMatrizContainer.innerHTML = info +
            `<div class="rounded-lg border overflow-x-auto" style="border-color: var(--border-color);">` +
                `<table class="w-full text-sm border-collapse" style="table-layout: fixed; min-width: 100%;">` +
                    `<thead><tr class="border-b border-red-600/30">` +
                        `<th class="text-center text-primary font-medium py-2 px-1 text-xs" style="width:36px; min-width:36px; max-width:36px;">N°</th>` +
                        `<th class="text-left text-primary font-medium py-2 px-2 text-xs" style="min-width:180px;">Pregunta</th>` +
                        thEval +
                    `</tr></thead>` +
                    `<tbody>${bodyHtml}</tbody>` +
                `</table>` +
            `</div>`;
    }

    function poblarFiltrosEvaluados() {
        const opciones = '<option value="">Todos</option>' +
            AUXILIARES_ROSTER.map(aux => `<option value="${aux.nombre}">${aux.nombre}</option>`).join('');
        if (filtroEvaluadoSelect) {
            const prev = filtroEvaluadoValor || filtroEvaluadoSelect.value || '';
            filtroEvaluadoSelect.innerHTML = opciones;
            filtroEvaluadoSelect.value = (prev && AUXILIARES_ROSTER.some(a => a.nombre === prev)) ? prev : '';
            filtroEvaluadoValor = filtroEvaluadoSelect.value || '';
        }
        if (filtroEvaluadorSelect) {
            const prev = filtroEvaluadorValor || filtroEvaluadorSelect.value || '';
            filtroEvaluadorSelect.innerHTML = opciones;
            filtroEvaluadorSelect.value = (prev && AUXILIARES_ROSTER.some(a => a.nombre === prev)) ? prev : '';
            filtroEvaluadorValor = filtroEvaluadorSelect.value || '';
        }
    }
    poblarFiltrosEvaluados();
    if (filtroEvaluadoSelect) filtroEvaluadoSelect.addEventListener('change', function() { filtroEvaluadoValor = this.value || ''; renderEvaluados(); });
    if (filtroEvaluadorSelect) filtroEvaluadorSelect.addEventListener('change', function() { filtroEvaluadorValor = this.value || ''; renderEvaluados(); });
    if (filtroEvaluadosSearch) filtroEvaluadosSearch.addEventListener('input', function() { filtroEvaluadosTexto = (this.value || '').trim().toLowerCase(); renderEvaluados(); });

    function getRolPorNombre(nombre) {
        const n = (nombre || '').trim();
        const u = USUARIOS.find(x => x.nombre === n);
        if (u) return u.rol;
        if (n === 'ADMIN') return 'Administrador / Jefe de Laboratorio';
        return '';
    }

    function nombreConRol(nombre) {
        const rol = getRolPorNombre(nombre);
        return rol ? `${nombre} (${rol})` : (nombre || '');
    }

    function agregarEstadisticas(evaluaciones) {
        const porAuxiliar = {};
        evaluaciones.forEach(ev => {
            const key = (ev.evaluado || '').trim();
            if (!key) return;
            if (!porAuxiliar[key]) porAuxiliar[key] = { count: 0, total: 0, areas: { p1: {s:0,c:0}, p2: {s:0,c:0}, p3: {s:0,c:0}, p4: {s:0,c:0}, p5: {s:0,c:0} } };
            const acc = porAuxiliar[key];
            acc.count += 1;
            acc.total += Number(ev.promedio) || 0;
            if (ev.areas && typeof ev.areas === 'object') {
                ['p1','p2','p3','p4','p5'].forEach(a => {
                    const v = Number(ev.areas[a]);
                    if (!isNaN(v) && ev.areas[a] !== null && ev.areas[a] !== undefined && ev.areas[a] !== '') {
                        acc.areas[a].s += v;
                        acc.areas[a].c += 1;
                    }
                });
            }
        });
        return porAuxiliar;
    }

    function formatAvg(sum, count) {
        return count > 0 ? (sum / count).toFixed(2) : '0.00';
    }

    function resolverPromediosAreas(st) {
        const claves = ['p1', 'p2', 'p3', 'p4', 'p5'];
        if (!st || st.count === 0) {
            return { areas: { p1: '0.00', p2: '0.00', p3: '0.00', p4: '0.00', p5: '0.00' }, general: '0.00' };
        }
        const generalFallback = st.total / st.count;
        const valores = {};
        const nums = [];
        claves.forEach(k => {
            const a = st.areas && st.areas[k];
            if (a && a.c > 0) {
                const v = a.s / a.c;
                valores[k] = v.toFixed(2);
                nums.push(v);
            } else {
                // Fallback para registros sin desglose por áreas: evita mostrar 0.00 en evaluados
                valores[k] = generalFallback.toFixed(2);
                nums.push(generalFallback);
            }
        });
        const general = nums.length ? (nums.reduce((s, v) => s + v, 0) / nums.length).toFixed(2) : '0.00';
        return { areas: valores, general };
    }

    function obtenerCatalogoPreguntas() {
        const areas = [
            { key: 'p1', titulo: '1. LIDERAZGO' },
            { key: 'p2', titulo: '2. TRABAJO EN EQUIPO' },
            { key: 'p3', titulo: '3. COMUNICACIÓN' },
            { key: 'p4', titulo: '4. INICIATIVA Y PROACTIVIDAD' },
            { key: 'p5', titulo: '5. RESOLUCIÓN DE PROBLEMAS' }
        ];
        return areas.map(a => {
            const section = document.querySelector('.competencia-section[data-section="' + a.key + '"]');
            const items = [];
            for (let j = 1; j <= 5; j++) {
                const id = a.key + '_' + j;
                let texto = id;
                const inp = document.querySelector('input.question-score[name="' + id + '"]');
                if (inp) {
                    const row = inp.closest('.criteria-row');
                    if (row) {
                        const p = row.querySelector('p.text-primary.text-sm');
                        if (p && p.textContent) texto = p.textContent.trim();
                    }
                }
                items.push({ id: id, texto: texto });
            }
            // Si el DOM tiene el título real, úsalo
            if (section) {
                const h3 = section.querySelector('h3');
                if (h3 && h3.textContent) a.titulo = h3.textContent.trim();
            }
            return { key: a.key, titulo: a.titulo, items: items };
        });
    }

    function agregarPromediosPorPregunta(evaluaciones, evaluadoSeleccionado) {
        const porPregunta = {};
        const seleccionado = (evaluadoSeleccionado || '').trim();
        evaluaciones.forEach(ev => {
            if (seleccionado && (ev.evaluado || '').trim() !== seleccionado) return;
            const resp = ev && ev.respuestas;
            if (!resp || typeof resp !== 'object') return;
            Object.keys(resp).forEach(id => {
                const v = Number(resp[id]);
                if (!isFinite(v)) return;
                if (!porPregunta[id]) porPregunta[id] = { sum: 0, count: 0 };
                porPregunta[id].sum += v;
                porPregunta[id].count += 1;
            });
        });
        return porPregunta;
    }

    function renderReportePreguntas(evaluaciones) {
        if (!reportePreguntasContainer) return;
        const evals = Array.isArray(evaluaciones) ? evaluaciones : getEvaluaciones();
        const catalogo = obtenerCatalogoPreguntas();
        const seleccionado = (reportePreguntasAuxiliarSeleccionado || (reportePreguntasAuxiliarSelect ? reportePreguntasAuxiliarSelect.value : '') || '').trim();
        const haySeleccion = !!seleccionado;
        const promedios = haySeleccion ? agregarPromediosPorPregunta(evals, seleccionado) : {};

        const areaVals = [];
        const bloquesHtml = catalogo.map(area => {
            let sumArea = 0;
            let countArea = 0;
            const rows = area.items.map((item, idx) => {
                const st = promedios[item.id];
                const tieneDato = haySeleccion && st && st.count > 0;
                const val = tieneDato ? (st.sum / st.count) : 0;
                const promedio = tieneDato ? val.toFixed(2) : '0.00';
                if (tieneDato) { sumArea += val; countArea += 1; }
                const textoLimpio = String(item.texto || '').replace(/^\s*\d+\.\s*/, '');
                return `<tr class="border-b" style="border-color: var(--border-color);">` +
                    `<td class="text-center text-secondary py-2.5 px-3">${idx + 1}</td>` +
                    `<td class="text-primary py-2.5 px-3 text-sm">${textoLimpio}</td>` +
                    `<td class="text-center text-secondary font-semibold py-2.5 px-3">${promedio}</td>` +
                `</tr>`;
            }).join('');
            const areaNum = (haySeleccion && countArea > 0) ? (sumArea / countArea) : 0;
            const promedioArea = (haySeleccion && countArea > 0) ? areaNum.toFixed(2) : '0.00';
            if (haySeleccion && countArea > 0) areaVals.push(areaNum);
            return `<div class="eval-card rounded-xl border overflow-hidden" style="border-color: var(--border-color);">` +
                `<button type="button" class="rp-accordion-header w-full text-left px-4 py-3 flex items-center justify-between gap-3" aria-expanded="false" style="background: var(--bg-secondary);">` +
                    `<span class="text-base font-semibold text-red-600 min-w-0">${area.titulo}</span>` +
                    `<span class="flex items-center gap-3 flex-shrink-0">` +
                        `<span class="text-sm text-secondary">Promedio del área: <span class="font-semibold text-primary">${promedioArea}</span></span>` +
                        `<svg class="rp-accordion-arrow w-4 h-4 text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>` +
                    `</span>` +
                `</button>` +
                `<div class="rp-accordion-body">` +
                    `<div class="rp-accordion-inner border-t" style="border-color: var(--border-color);">` +
                        `<div class="overflow-x-auto">` +
                            `<table class="w-full">` +
                                `<thead><tr class="border-b border-red-600/20">` +
                                    `<th class="text-center text-primary font-medium py-2.5 px-3 w-12">N°</th>` +
                                    `<th class="text-left text-primary font-medium py-2.5 px-3">Pregunta</th>` +
                                    `<th class="text-center text-primary font-medium py-2.5 px-3 w-36">Promedio</th>` +
                                `</tr></thead>` +
                                `<tbody>${rows}</tbody>` +
                            `</table>` +
                        `</div>` +
                    `</div>` +
                `</div>` +
            `</div>`;
        }).join('');

        const promedioFinal = (haySeleccion && areaVals.length > 0) ? (areaVals.reduce((s, v) => s + v, 0) / areaVals.length).toFixed(2) : '0.00';
        const resumenHtml = `<div class="eval-card rounded-xl border p-4 mb-4 flex items-center justify-between gap-4" style="border-color: var(--border-color); background: var(--bg-secondary);">` +
            `<div>` +
                `<p class="text-xs uppercase tracking-wide text-muted">Promedio Final</p>` +
                `<p class="text-sm text-secondary mt-0.5">${haySeleccion ? ('De: <span class="text-primary font-medium">' + seleccionado + '</span>') : 'Seleccione un auxiliar para ver el cálculo'}</p>` +
            `</div>` +
            `<div class="text-right">` +
                `<span class="text-2xl font-bold ${haySeleccion ? 'text-red-500' : 'text-muted'}">${promedioFinal}</span>` +
                `<span class="text-xs text-muted ml-1">/ 5.00</span>` +
            `</div>` +
        `</div>`;

        reportePreguntasContainer.innerHTML = resumenHtml + bloquesHtml;

        reportePreguntasContainer.querySelectorAll('.rp-accordion-header').forEach(btn => {
            btn.addEventListener('click', function() {
                const expanded = this.getAttribute('aria-expanded') === 'true';
                const body = this.nextElementSibling;
                this.setAttribute('aria-expanded', expanded ? 'false' : 'true');
                if (body) body.classList.toggle('is-open', !expanded);
            });
        });
    }
    
    function renderEvaluados() {
        const evaluaciones = getEvaluaciones();
        const stats = agregarEstadisticas(evaluaciones);
        if (evaluadosCount) evaluadosCount.textContent = String(evaluaciones.length);
        if (promedioGeneralGlobal) {
            if (evaluaciones.length === 0) {
                promedioGeneralGlobal.textContent = '0.00';
            } else {
                const total = evaluaciones.reduce((sum, ev) => sum + (Number(ev.promedio) || 0), 0);
                promedioGeneralGlobal.textContent = (total / evaluaciones.length).toFixed(2);
            }
        }
        if (evaluadosTableBody) {
            const q = (filtroEvaluadosTexto || '').trim().toLowerCase();
            const evaluacionesFiltradas = [...evaluaciones]
                .filter(ev => {
                    const evaluado = (ev.evaluado || '').trim();
                    const evaluador = (ev.evaluador || '').trim();
                    if (filtroEvaluadoValor && evaluado !== filtroEvaluadoValor) return false;
                    if (filtroEvaluadorValor && evaluador !== filtroEvaluadorValor) return false;
                    if (q) {
                        const rolEvaluado = (getRolPorNombre(evaluado) || '').toLowerCase();
                        const rolEvaluador = (getRolPorNombre(evaluador) || '').toLowerCase();
                        const blob = (evaluado + ' ' + evaluador + ' ' + rolEvaluado + ' ' + rolEvaluador).toLowerCase();
                        if (!blob.includes(q)) return false;
                    }
                    return true;
                })
                .sort((a, b) => (a.evaluado || '').localeCompare((b.evaluado || ''), 'es', { sensitivity: 'base' }));

            if (evaluacionesFiltradas.length === 0) {
                const msg = evaluaciones.length === 0 ? 'No hay evaluaciones registradas.' : 'No hay registros que coincidan con los filtros.';
                evaluadosTableBody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-6 px-4">${msg}</td></tr>`;
            } else {
                evaluadosTableBody.innerHTML = evaluacionesFiltradas.map((ev, idx) => {
                    const evaluado = (ev.evaluado || '').trim();
                    const evaluador = (ev.evaluador || '').trim();
                    const rolEvaluado = getRolPorNombre(evaluado) || '-';
                    const rolEvaluador = getRolPorNombre(evaluador) || '-';
                    const promedio = Number(ev.promedio || 0).toFixed(2);
                    return `<tr class="border-b" style="border-color: var(--border-color);"><td class="text-center text-secondary py-3 px-4">${idx + 1}</td><td class="text-primary py-3 px-4">${evaluado}</td><td class="text-center text-secondary py-3 px-4">${rolEvaluado}</td><td class="text-primary py-3 px-4">${evaluador}</td><td class="text-center text-secondary py-3 px-4">${rolEvaluador}</td><td class="text-center text-secondary font-semibold py-3 px-4">${promedio}</td></tr>`;
                }).join('');
            }
        }

        if (consolidadosTableBody) {
            consolidadosTableBody.innerHTML = AUXILIARES_ROSTER.map(aux => {
                const st = stats[aux.nombre] || { count: 0, total: 0 };
                const promedioFinal = st.count > 0 ? (st.total / st.count).toFixed(2) : '0.00';
                return `<tr class="border-b" style="border-color: var(--border-color);"><td class="text-primary py-3 px-4">${aux.nombre}</td><td class="text-center text-secondary font-semibold py-3 px-4">${promedioFinal}</td><td class="text-center text-secondary py-3 px-4">${st.count}</td><td class="text-center text-secondary py-3 px-4">${aux.rol}</td></tr>`;
            }).join('');
        }

        renderReporteGlobalMatriz(evaluaciones);

        if (auxiliaresTableBody) {
            auxiliaresTableBody.innerHTML = AUXILIARES_ROSTER.map((aux, idx) => {
                const st = stats[aux.nombre] || { count: 0, total: 0 };
                const promedio = st.count > 0 ? (st.total / st.count).toFixed(2) : '0.00';
                return `<tr class="border-b" style="border-color: var(--border-color);"><td class="text-center text-secondary py-3 px-4">${idx + 1}</td><td class="text-primary py-3 px-4">${aux.nombre}</td><td class="text-center text-secondary py-3 px-4">${aux.registro}</td><td class="text-center text-secondary py-3 px-4">${aux.rol}</td><td class="text-center text-secondary py-3 px-4">${st.count}</td><td class="text-center text-secondary font-semibold py-3 px-4">${promedio}</td></tr>`;
            }).join('');
        }

        renderProgresoEvaluadores(evaluaciones);
        renderReportePreguntas(evaluaciones);
    }

    function renderProgresoEvaluadores(evaluaciones) {
        if (!progresoEvaluadoresContainer) return;
        const totalObjetivo = AUXILIARES_ROSTER.length; // 12
        const rosterNombres = new Set(AUXILIARES_ROSTER.map(a => a.nombre));
        const porEvaluador = {};
        AUXILIARES_ROSTER.forEach(aux => { porEvaluador[aux.nombre] = []; });
        evaluaciones.forEach(ev => {
            const evaluador = (ev.evaluador || '').trim();
            if (!evaluador) return;
            if (!porEvaluador[evaluador]) porEvaluador[evaluador] = [];
            porEvaluador[evaluador].push(ev);
        });

        progresoEvaluadoresContainer.innerHTML = AUXILIARES_ROSTER.map(aux => {
            const registros = (porEvaluador[aux.nombre] || []).slice().sort((a, b) => (a.evaluado || '').localeCompare((b.evaluado || ''), 'es', { sensitivity: 'base' }));
            const evaluadosUnicos = new Set(registros.map(r => (r.evaluado || '').trim()).filter(n => n && rosterNombres.has(n)));
            let completados = evaluadosUnicos.size;
            if (completados > totalObjetivo) completados = totalObjetivo;
            const faltan = Math.max(0, totalObjetivo - completados);
            const pct = totalObjetivo > 0 ? Math.round((completados / totalObjetivo) * 100) : 0;
            const completo = completados >= totalObjetivo;
            const msg = completo
                ? `<p class="text-emerald-500 text-sm font-medium">Proceso de evaluación completado (12/12)</p>`
                : `<p class="text-amber-500 text-sm">Falta calificar a ${faltan} auxiliar${faltan === 1 ? '' : 'es'}.</p>`;

            let detalleHtml = '';
            if (registros.length === 0) {
                detalleHtml = `<p class="text-muted text-sm">Todavía no registra evaluaciones realizadas.</p>`;
            } else {
                const rows = registros.map((ev, idx) => {
                    const evaluado = (ev.evaluado || '').trim();
                    const rolEvaluado = getRolPorNombre(evaluado) || '-';
                    const promedio = Number(ev.promedio || 0).toFixed(2);
                    return `<tr class="border-b" style="border-color: var(--border-color);"><td class="text-center text-secondary py-2 px-3">${idx + 1}</td><td class="text-primary py-2 px-3">${evaluado}</td><td class="text-center text-secondary py-2 px-3">${rolEvaluado}</td><td class="text-center text-secondary font-semibold py-2 px-3">${promedio}</td></tr>`;
                }).join('');
                detalleHtml = `
                    <div class="overflow-x-auto mt-2">
                        <table class="w-full text-sm">
                            <thead>
                                <tr class="border-b border-red-600/30">
                                    <th class="text-center text-primary font-medium py-2 px-3 w-12">N°</th>
                                    <th class="text-left text-primary font-medium py-2 px-3">Nombre del auxiliar evaluado</th>
                                    <th class="text-center text-primary font-medium py-2 px-3">Rol</th>
                                    <th class="text-center text-primary font-medium py-2 px-3">Promedio Final</th>
                                </tr>
                            </thead>
                            <tbody>${rows}</tbody>
                        </table>
                    </div>`;
            }

            return `
                <div class="eval-card rounded-xl border" style="border-color: var(--border-color); overflow: hidden;">
                    <button type="button" class="progreso-eval-header w-full text-left p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                        <div class="min-w-0">
                            <div class="text-primary font-semibold">${aux.nombre}</div>
                            <div class="text-xs text-muted mt-0.5">${aux.registro} · ${aux.rol}</div>
                        </div>
                        <div class="flex items-center gap-3 flex-shrink-0">
                            <span class="text-sm font-semibold text-primary">${completados} de ${totalObjetivo} evaluados</span>
                            <div class="w-32 h-2.5 rounded-full border" style="border-color: var(--border-color); background: rgba(0,0,0,0.15);">
                                <div class="h-full rounded-full" style="width: ${pct}%; background: #dc2626;"></div>
                            </div>
                            <svg class="progreso-eval-arrow w-4 h-4 text-muted transition-transform duration-200" style="transform: rotate(-90deg);" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                        </div>
                    </button>
                    <div class="progreso-eval-content hidden px-4 pb-4 border-t" style="border-color: var(--border-color);">
                        <div class="pt-3 space-y-2">${msg}${detalleHtml}</div>
                    </div>
                </div>`;
        }).join('');

        progresoEvaluadoresContainer.querySelectorAll('.progreso-eval-header').forEach(btn => {
            btn.addEventListener('click', function() {
                const content = this.nextElementSibling;
                const arrow = this.querySelector('.progreso-eval-arrow');
                if (!content) return;
                const hidden = content.classList.toggle('hidden');
                if (arrow) arrow.style.transform = hidden ? 'rotate(-90deg)' : 'rotate(0deg)';
            });
        });
    }

    renderEvaluados();
    actualizarProgresoAreas();
    actualizarEstadoEvaluacion();

    
    if (guardarBtn) {
        guardarBtn.addEventListener('click', async function() {
            if (!auxiliarSelect) return;
            const auxiliar = auxiliarSelect.value;
            if (!auxiliar) {
                showAppModal('Por favor, seleccione un auxiliar a evaluar.', {
                    onClose: function() { if (auxiliarInput) auxiliarInput.focus(); }
                });
                return;
            }
            const questionScores = document.querySelectorAll('.question-score');
            let todosCalificados = true;
            questionScores.forEach(input => {
                if (!input.value || input.value === '') {
                    todosCalificados = false;
                }
            });
            if (!todosCalificados) {
                showAppModal('Por favor, califique todas las preguntas de las 5 áreas antes de guardar.');
                return;
            }
            let totalPuntos = 0;
            let count = 0;
            questionScores.forEach(input => {
                if (input.value && input.value !== '') {
                    totalPuntos += parseInt(input.value, 10);
                    count++;
                }
            });
            const promedio = count > 0 ? totalPuntos / count : 0;
            const areas = {};
            ['p1', 'p2', 'p3', 'p4', 'p5'].forEach(area => {
                let s = 0, c = 0;
                for (let j = 1; j <= 5; j++) {
                    const inp = document.querySelector('input.question-score[name="' + area + '_' + j + '"]');
                    if (inp && inp.value && inp.value !== '') {
                        s += parseInt(inp.value, 10);
                        c++;
                    }
                }
                areas[area] = c > 0 ? Number((s / c).toFixed(2)) : 0;
            });
            const respuestas = {};
            questionScores.forEach(input => {
                if (input && input.name && input.value !== '') {
                    respuestas[input.name] = parseInt(input.value, 10);
                }
            });
            const evaluadorNombre = currentUser ? currentUser.nombre : 'Desconocido';
            const registro = {
                evaluado: auxiliar,
                evaluador: evaluadorNombre,
                promedio: Number(promedio.toFixed(2)),
                fecha: new Date().toISOString(),
                areas: areas,
                respuestas: respuestas
            };

            const uid = fbAuth && fbAuth.currentUser ? fbAuth.currentUser.uid : null;

            guardarBtn.disabled = true;
            try {
                if (!fbDb || !syncEvaluacionesActiva || !currentUser) {
                    throw new Error('Sin sesión activa o conexión con Firestore.');
                }
                await fbDb.collection('evaluaciones').add(evaluacionAFirestore(registro, uid));
                if (currentUser) filtrarAutoEvaluacion(currentUser.nombre);
                showAppModal('Evaluación guardada correctamente\n\nAuxiliar: ' + auxiliar + '\nPuntaje Global: ' + promedio.toFixed(2));
                limpiarEvaluacion();
            } catch (error) {
                console.error('Guardar evaluación:', error);
                showAppModal('No se pudo guardar la evaluación en la nube.\n\nVerifique su conexión e intente de nuevo.');
            } finally {
                guardarBtn.disabled = false;
            }
        });
    }
    
    function limpiarEvaluacion() {
        if (auxiliarSelect) auxiliarSelect.value = "";
        if (auxiliarInput) auxiliarInput.value = "";
        document.querySelectorAll('.question-score').forEach(input => { input.value = ''; });
        document.querySelectorAll('.question-dropdown-text').forEach(span => {
            span.textContent = 'Seleccionar calificación';
        });
        document.querySelectorAll('.question-dropdown-menu').forEach(m => m.classList.add('hidden'));
        if (puntajeGlobal) puntajeGlobal.textContent = '0.0';
        actualizarProgresoAreas();
        actualizarEstadoEvaluacion();
        if (currentUser && (currentUser.rol === 'Auxiliar' || currentUser.rol === 'Administrativo')) {
            filtrarAutoEvaluacion(currentUser.nombre);
        }
    }
});
