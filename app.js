// Sistema de Evaluación de Auxiliares de Laboratorio
// Las contraseñas viven únicamente en Firebase Authentication (hash seguro del
// lado del servidor). Firestore solo guarda el perfil y el estado de la cuenta.

const FIREBASE_EMAIL_DOMAIN = 'scorelab-app.web.app';
const ROL_ADMIN = 'Administrador / Jefe de Laboratorio';
const ROLES_PERMITIDOS = ['Auxiliar', 'Administrativo'];
const CARRERA_SISTEMAS = 'Ingeniería de Sistemas';
const CARRERA_REDES = 'Ingeniería de Redes y Telecomunicaciones';
const CARRERAS_PERMITIDAS = [CARRERA_SISTEMAS, CARRERA_REDES];

// Carrera por defecto: todos los auxiliares son de Sistemas, excepto Sabrina
// Morales (Morales Veizaga Sabrina Isabel), que es de Redes y Telecomunicaciones.
function esSabrinaMorales(usuario) {
    const limpio = function(valor) {
        return String(valor == null ? '' : valor)
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    };
    const nombre = limpio(usuario && (usuario.nombre || [usuario.nombrePila, usuario.apellido].filter(Boolean).join(' ')));
    if (nombre === 'morales veizaga sabrina isabel' || nombre === 'sabrina morales') return true;
    const login = limpio(usuario && usuario.usuario);
    return login.indexOf('sabrina') >= 0 || login.indexOf('morales') >= 0;
}

function carreraPorDefecto(usuario) {
    return esSabrinaMorales(usuario) ? CARRERA_REDES : CARRERA_SISTEMAS;
}

// Si Firestore ya tiene una carrera guardada, se respeta tal cual; si no,
// se aplica la regla anterior únicamente para la visualización.
function carreraEfectiva(usuario) {
    const guardada = String((usuario && usuario.carrera) || '').trim();
    return guardada || carreraPorDefecto(usuario);
}

function normalizarUsuario(valor) {
    return String(valor == null ? '' : valor).trim().toUpperCase();
}

function usuarioDocId(valor) {
    return normalizarUsuario(valor).toLowerCase();
}

function normalizarRegistro(valor) {
    return String(valor == null ? '' : valor).trim().toUpperCase();
}

function registroDocId(valor) {
    return normalizarRegistro(valor).toLowerCase();
}

function nombreLimpio(valor) {
    return String(valor == null ? '' : valor).trim().replace(/\s+/g, ' ');
}

function passwordFirebase(password) {
    const p = String(password == null ? '' : password).trim().toUpperCase();
    // Firebase exige mínimo 6 caracteres. A las contraseñas cortas se les agrega
    // un sufijo interno invisible para el usuario (ej. RUDDY -> RUDDY2026).
    return p.length >= 6 ? p : p + '2026';
}

// Contraseñas de entrega. Si el usuario ingresa con una de ellas, el sistema
// debe obligarlo a establecer una clave propia antes de usar la aplicación.
const PASSWORDES_INICIALES = ['123456', '1al6'];

// Gestión académica mostrada en las cuentas de los evaluadores. El valor puede
// cambiarse solo desde el panel administrativo y se guarda en configuracion/gestion.
const GESTION_POR_DEFECTO = '2026';

function esPasswordInicial(password) {
    const normalizada = passwordFirebase(password);
    return PASSWORDES_INICIALES.some(function(clave) {
        return normalizada === passwordFirebase(clave);
    });
}

function periodoActual(fecha) {
    const d = fecha instanceof Date ? fecha : new Date();
    const anio = d.getFullYear();
    const semestre = (d.getMonth() + 1) <= 6 ? '1' : '2';
    return anio + '-' + semestre;
}

function periodoDeEvaluacion(ev) {
    if (ev && typeof ev.periodo === 'string' && ev.periodo.trim()) return ev.periodo.trim();
    const fecha = ev && ev.fecha ? new Date(ev.fecha) : null;
    if (fecha && !isNaN(fecha.getTime())) return periodoActual(fecha);
    return 'Sin período';
}

function segmentoClave(valor) {
    return normalizarUsuario(valor).replace(/[^A-Z0-9._-]/g, '_');
}

function claveEvaluacion(evaluadorClave, evaluadoClave, periodo) {
    return 'ev_' + segmentoClave(evaluadorClave) + '_' + segmentoClave(evaluadoClave) + '_' + segmentoClave(periodo);
}

function formatearFechaHora(valor) {
    const fecha = valor ? new Date(valor) : null;
    if (!fecha || isNaN(fecha.getTime())) return '';
    return fecha.toLocaleString('es-BO', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
    });
}

function generarPasswordTemporal() {
    const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const numeros = '23456789';
    const simbolos = '@#$%&*';
    let base = '';
    for (let i = 0; i < 6; i++) base += letras[Math.floor(Math.random() * letras.length)];
    for (let i = 0; i < 3; i++) base += numeros[Math.floor(Math.random() * numeros.length)];
    base += simbolos[Math.floor(Math.random() * simbolos.length)];
    return base;
}

function emailInternoNuevo(usuario) {
    const base = String(usuario == null ? '' : usuario)
        .trim().toLowerCase()
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 24) || 'usuario';
    const sufijo = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return base + '.' + sufijo + '@' + FIREBASE_EMAIL_DOMAIN;
}

document.addEventListener('DOMContentLoaded', function() {
    // ===== Apertura nueva de la aplicación =====
    // Solo se conserva el avance de la evaluación al recargar la misma pestaña
    // o al volver con el botón Atrás/Adelante. Si la aplicación o el navegador
    // se abren de cero, el borrador anterior se descarta al iniciar sesión (así
    // la evaluación empieza desde 0), pero el cierre por inactividad dentro de
    // esta misma sesión sí conserva el avance.
    let permitirRestaurarBorrador = false;
    try {
        const navEntry = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
        const tipoNavegacion = navEntry ? navEntry.type : '';
        const esRecarga = tipoNavegacion === 'reload' || tipoNavegacion === 'back_forward';
        // La marca de sesión vive solo mientras la pestaña/navegador siga abierto.
        const marcaSesion = sessionStorage.getItem('scorelab_sesion_abierta_v1') === '1';
        sessionStorage.setItem('scorelab_sesion_abierta_v1', '1');
        permitirRestaurarBorrador = esRecarga && marcaSesion;
    } catch (e) {
        permitirRestaurarBorrador = false;
    }

    // Las evaluaciones se cargan únicamente desde Firestore al iniciar sesión.
    const loginScreen = document.getElementById('loginScreen');
    const evaluationPanel = document.getElementById('evaluationPanel');
    const adminDashboard = document.getElementById('adminDashboard');
    const loginForm = document.getElementById('loginForm');
    const loginError = document.getElementById('loginError');
    const loginPasswordInput = document.getElementById('password');
    const togglePassword = document.getElementById('togglePassword');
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
    const firebaseConfig = window.FIREBASE_CONFIG || null;

    // Datos dinámicos de usuarios (Firestore es la fuente de verdad).
    let usuariosCache = [];
    let AUXILIARES_ROSTER = [];
    let EVALUADORES_ROSTER = [];
    let syncUsuariosActiva = false;
    let unsubscribeUsuarios = null;
    let unsubscribePerfilPropio = null;
    let loginEnProceso = false;
    let usuarioEditandoUid = null;
    let usuarioResetUid = null;
    let confirmResolver = null;

    // Modales de gestión de usuarios.
    const usuarioModal = document.getElementById('usuarioModal');
    const usuarioModalTitle = document.getElementById('usuarioModalTitle');
    const usuarioModalSubtitle = document.getElementById('usuarioModalSubtitle');
    const usuarioForm = document.getElementById('usuarioForm');
    const usuarioFormError = document.getElementById('usuarioFormError');
    const usuarioFormCancelar = document.getElementById('usuarioFormCancelar');
    const usuarioFormGuardar = document.getElementById('usuarioFormGuardar');
    const nuevoNombreInput = document.getElementById('nuevoNombre');
    const nuevoApellidoInput = document.getElementById('nuevoApellido');
    const nuevoRegistroInput = document.getElementById('nuevoRegistro');
    const nuevoRolSelect = document.getElementById('nuevoRol');
    const nuevaCarreraSelect = document.getElementById('nuevaCarrera');
    const nuevoUsuarioInput = document.getElementById('nuevoUsuario');
    const nuevoPasswordInput = document.getElementById('nuevoPassword');
    const nuevoPasswordConfirmInput = document.getElementById('nuevoPasswordConfirm');
    const credencialesSection = document.getElementById('credencialesSection');
    const passwordGeneradaAviso = document.getElementById('passwordGeneradaAviso');
    const btnRegistrarUsuario = document.getElementById('btnRegistrarUsuario');

    const resetPasswordModal = document.getElementById('resetPasswordModal');
    const resetPasswordForm = document.getElementById('resetPasswordForm');
    const resetPasswordInput = document.getElementById('resetPasswordInput');
    const resetPasswordUsuario = document.getElementById('resetPasswordUsuario');
    const resetPasswordError = document.getElementById('resetPasswordError');
    const resetPasswordCancelar = document.getElementById('resetPasswordCancelar');

    const confirmModal = document.getElementById('confirmModal');
    const confirmTitle = document.getElementById('confirmTitle');
    const confirmMessage = document.getElementById('confirmMessage');
    const confirmAceptar = document.getElementById('confirmAceptar');
    const confirmCancelar = document.getElementById('confirmCancelar');

    const periodoEvaluacionInfo = document.getElementById('periodoEvaluacionInfo');
    const gestionSidebarValor = document.getElementById('gestionSidebarValor');
    const configGestionForm = document.getElementById('configGestionForm');
    const configGestionInput = document.getElementById('configGestionInput');
    const configGestionError = document.getElementById('configGestionError');

    let gestionCache = GESTION_POR_DEFECTO;
    let gestionDocExiste = false;
    let syncGestionActiva = false;
    let unsubscribeGestion = null;

    function normalizarGestion(valor) {
        const texto = String(valor == null ? '' : valor).trim().toUpperCase();
        // Acepta el año de 4 dígitos; también interpreta un valor antiguo
        // con formato de rango, quedándose solo con el primer año para migrarlo.
        const partes = texto.match(/^(\d{4})(?:-\d{4})?$/);
        return partes ? partes[1] : null;
    }

    function actualizarVistaGestion() {
        if (periodoEvaluacionInfo) periodoEvaluacionInfo.textContent = gestionCache;
        if (gestionSidebarValor) gestionSidebarValor.textContent = gestionCache;
        if (configGestionInput && document.activeElement !== configGestionInput) {
            configGestionInput.value = gestionCache;
        }
    }

    function mostrarErrorGestion(mensaje) {
        if (!configGestionError) return;
        configGestionError.textContent = mensaje || '';
        configGestionError.classList.toggle('hidden', !mensaje);
    }

    // Modal de cambio de contraseña
    const cambioPasswordModal = document.getElementById('cambioPasswordModal');
    const cambioPasswordForm = document.getElementById('cambioPasswordForm');
    const nuevaPasswordInput = document.getElementById('nuevaPassword');
    const repetirPasswordInput = document.getElementById('repetirPassword');
    const toggleNuevaPassword = document.getElementById('toggleNuevaPassword');
    const toggleRepetirPassword = document.getElementById('toggleRepetirPassword');
    const cambioPasswordError = document.getElementById('cambioPasswordError');
    const cambioPasswordUsuario = document.getElementById('cambioPasswordUsuario');
    const cambioPasswordCancelar = document.getElementById('cambioPasswordCancelar');
    const cambioPasswordCambiar = document.getElementById('cambioPasswordCambiar');
    const cambioPasswordTitle = document.getElementById('cambioPasswordTitle');
    const cambioPasswordNota = document.getElementById('cambioPasswordNota');
    const cambiarPasswordBtn = document.getElementById('cambiarPasswordBtn');
    const reautenticacionSection = document.getElementById('reautenticacionSection');
    const passwordActualInput = document.getElementById('passwordActual');
    const togglePasswordActual = document.getElementById('togglePasswordActual');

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
    const auxiliarOptionsList = document.getElementById('auxiliarOptionsList');
    const puntajeGlobal = document.getElementById('puntajeGlobal');
    const guardarBtn = document.getElementById('guardarBtn');
    
    const radioButtons = document.querySelectorAll('input[type="radio"]');

    function getAuxiliarOptions() {
        return document.querySelectorAll('.auxiliar-option');
    }
    
    let currentUser = null;
    let auxiliarSeleccionadoConfirmado = '';
    let auxiliarDeRespuestas = '';
    let modoSoloLectura = false;

    // ===== Cierre automático de sesión por inactividad =====
    // Se aplica a las 13 cuentas (ADMIN y auxiliares), en celular y computadora.
    // 3 minutos de inactividad; aviso a los 20 segundos finales (160 s sin actividad).
    const INACTIVIDAD_MS = 180000;
    const AVISO_INACTIVIDAD_MS = 20000;
    const RETARDO_AVISO_INACTIVIDAD_MS = INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS;
    const EVENTOS_ACTIVIDAD = ['mousedown', 'mousemove', 'pointerdown', 'touchstart', 'touchmove', 'keydown', 'wheel', 'scroll', 'input', 'change'];
    const inactividadModal = document.getElementById('inactividadModal');
    const inactividadMensaje = document.getElementById('inactividadMensaje');
    const inactividadCancelarBtn = document.getElementById('inactividadCancelarBtn');
    let temporizadorInactividad = null;
    let temporizadorCuentaInactividad = null;
    let segundosRestantesInactividad = 0;
    let avisoInactividadAbierto = false;
    let ultimaActividadTs = 0;
    let cambioPasswordAbierto = false;

    function actualizarTextoAvisoInactividad() {
        if (!inactividadMensaje) return;
        inactividadMensaje.textContent = 'Su sesión está por cerrarse por inactividad en ' + segundosRestantesInactividad + ' segundos.';
    }

    function ocultarAvisoInactividad() {
        avisoInactividadAbierto = false;
        if (inactividadModal) {
            inactividadModal.classList.remove('is-open');
            inactividadModal.setAttribute('aria-hidden', 'true');
        }
    }

    function detenerTemporizadorInactividad() {
        if (temporizadorInactividad !== null) {
            clearTimeout(temporizadorInactividad);
            temporizadorInactividad = null;
        }
        if (temporizadorCuentaInactividad !== null) {
            clearInterval(temporizadorCuentaInactividad);
            temporizadorCuentaInactividad = null;
        }
        segundosRestantesInactividad = 0;
        ocultarAvisoInactividad();
    }

    function mostrarAvisoInactividad() {
        if (!currentUser || avisoInactividadAbierto || cambioPasswordAbierto) return;
        avisoInactividadAbierto = true;
        segundosRestantesInactividad = AVISO_INACTIVIDAD_MS / 1000;
        actualizarTextoAvisoInactividad();
        if (inactividadModal) {
            inactividadModal.setAttribute('aria-hidden', 'false');
            requestAnimationFrame(function() {
                inactividadModal.classList.add('is-open');
                if (inactividadCancelarBtn) {
                    try { inactividadCancelarBtn.focus(); } catch (e) {}
                }
            });
        }
        temporizadorCuentaInactividad = setInterval(function() {
            segundosRestantesInactividad -= 1;
            if (segundosRestantesInactividad <= 0) {
                segundosRestantesInactividad = 0;
                actualizarTextoAvisoInactividad();
                detenerTemporizadorInactividad();
                cerrarSesionPorInactividad();
                return;
            }
            actualizarTextoAvisoInactividad();
        }, 1000);
    }

    function programarCierrePorInactividad() {
        detenerTemporizadorInactividad();
        if (!currentUser) return;
        if (cambioPasswordAbierto) return;
        temporizadorInactividad = setTimeout(function() {
            temporizadorInactividad = null;
            if (!currentUser || cambioPasswordAbierto) return;
            mostrarAvisoInactividad();
        }, RETARDO_AVISO_INACTIVIDAD_MS);
    }

    function reiniciarTemporizadorInactividad() {
        ultimaActividadTs = Date.now();
        programarCierrePorInactividad();
    }

    // Cualquier manipulación (clic, movimiento, tecla, scroll, toque) reinicia el
    // conteo completo de 3 minutos, salvo que el aviso de inactividad esté abierto.
    // Se limita a una actualización cada 300 ms para no reprogramar en exceso.
    function registrarActividad() {
        if (!currentUser) return;
        if (cambioPasswordAbierto) return;
        if (avisoInactividadAbierto) return;
        const ahora = Date.now();
        if (ahora - ultimaActividadTs < 300) return;
        ultimaActividadTs = ahora;
        programarCierrePorInactividad();
    }

    EVENTOS_ACTIVIDAD.forEach(function(evento) {
        document.addEventListener(evento, registrarActividad, { passive: true, capture: true });
    });

    if (inactividadCancelarBtn) {
        inactividadCancelarBtn.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            ocultarAvisoInactividad();
            detenerTemporizadorInactividad();
            reiniciarTemporizadorInactividad();
        });
    }

    function cerrarSesionPorInactividad() {
        detenerTemporizadorInactividad();
        guardarBorradorEvaluacion();
        if (appModal && appModal.classList.contains('is-open')) hideAppModal();
        cerrarMenuMovil();
        cerrarSesion();
    }

    // ===== Aviso para cambiar contraseña =====
    // Firestore es la única fuente de verdad: si passwordCambiada no es true,
    // se muestra el recordatorio al iniciar sesión, pero se puede cancelar.
    function nombreParaCambioPassword() {
        if (!currentUser) return '';
        if (currentUser.usuario === 'ADMIN') return 'Ing. Ruddy Choque Churata';
        return currentUser.nombre || currentUser.usuario;
    }

    function mostrarErrorCambioPassword(mensaje) {
        if (!cambioPasswordError) return;
        cambioPasswordError.textContent = mensaje;
        cambioPasswordError.classList.remove('hidden');
    }

    function ocultarErrorCambioPassword() {
        if (cambioPasswordError) cambioPasswordError.classList.add('hidden');
    }

    function abrirModalCambioPassword(opciones) {
        if (!cambioPasswordModal) return;
        const primerIngreso = !!(opciones && opciones.primerIngreso);
        cambioPasswordAbierto = true;
        detenerTemporizadorInactividad();
        restablecerCampoPassword(nuevaPasswordInput, toggleNuevaPassword);
        restablecerCampoPassword(repetirPasswordInput, toggleRepetirPassword);
        restablecerCampoPassword(passwordActualInput, togglePasswordActual);
        if (reautenticacionSection) reautenticacionSection.classList.add('hidden');
        ocultarErrorCambioPassword();
        if (cambioPasswordTitle) {
            cambioPasswordTitle.textContent = 'Cambiar contraseña';
        }
        if (cambioPasswordUsuario) {
            cambioPasswordUsuario.textContent = 'Usuario: ' + nombreParaCambioPassword();
        }
        if (cambioPasswordNota) {
            cambioPasswordNota.textContent = primerIngreso
                ? 'Puede cambiarla ahora o cancelar y hacerlo después desde «Cambiar contraseña». Mínimo 6 caracteres.'
                : 'Puede cambiar su contraseña las veces que necesite. Mínimo 6 caracteres.';
        }
        if (cambioPasswordCancelar) cambioPasswordCancelar.classList.remove('hidden');
        if (cambioPasswordCambiar) cambioPasswordCambiar.disabled = false;
        cambioPasswordModal.setAttribute('aria-hidden', 'false');
        cambioPasswordModal.classList.add('is-open');
        setTimeout(function() {
            if (cambioPasswordAbierto && nuevaPasswordInput) {
                try { nuevaPasswordInput.focus(); } catch (e) {}
            }
        }, 150);
    }

    function cerrarModalCambioPassword() {
        if (cambioPasswordModal) {
            cambioPasswordModal.classList.remove('is-open');
            cambioPasswordModal.setAttribute('aria-hidden', 'true');
        }
        cambioPasswordAbierto = false;
        restablecerCampoPassword(nuevaPasswordInput, toggleNuevaPassword);
        restablecerCampoPassword(repetirPasswordInput, toggleRepetirPassword);
        restablecerCampoPassword(passwordActualInput, togglePasswordActual);
        if (reautenticacionSection) reautenticacionSection.classList.add('hidden');
        ocultarErrorCambioPassword();
        if (currentUser) reiniciarTemporizadorInactividad();
    }

    function mostrarCambioPasswordSiCorresponde() {
        if (!currentUser) return;
        // Cuentas nuevas, claves restablecidas y accesos con la contraseña de
        // entrega quedan con passwordCambiada = false. Se muestra el aviso, pero
        // el usuario puede cancelar y continuar con su sesión.
        if (currentUser.passwordCambiada !== true) {
            abrirModalCambioPassword({ primerIngreso: true });
        }
    }

    async function registrarCambioPasswordEnNube(uid) {
        if (!fbDb || !uid) return;
        try {
            await fbDb.collection('usuarios').doc(uid).set({
                passwordCambiada: true,
                actualizado: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
        } catch (e) {
            console.warn('No se pudo sincronizar el cambio de contraseña:', e);
        }
    }

    function mensajeErrorCambioPassword(error) {
        const codigo = error && error.code ? error.code : '';
        if (codigo === 'auth/requires-recent-login') return 'Por seguridad, ingrese su contraseña actual para confirmar el cambio.';
        if (codigo === 'auth/weak-password') return 'La contraseña es demasiado débil. Use al menos 6 caracteres.';
        if (codigo === 'auth/wrong-password' || codigo === 'auth/invalid-credential' || codigo === 'auth/invalid-password') {
            return 'La contraseña actual no es correcta. Intente de nuevo.';
        }
        if (codigo === 'auth/network-request-failed') return 'Error de conexión. Revise su internet e intente de nuevo.';
        if (codigo === 'auth/too-many-requests') return 'Demasiados intentos. Espere un momento y vuelva a intentar.';
        return 'No se pudo cambiar la contraseña. Intente de nuevo.';
    }

    function mostrarReautenticacion() {
        if (reautenticacionSection) reautenticacionSection.classList.remove('hidden');
        if (passwordActualInput) {
            passwordActualInput.value = '';
            setTimeout(function() {
                try { passwordActualInput.focus(); } catch (e) {}
            }, 80);
        }
    }

    if (cambiarPasswordBtn) {
        cambiarPasswordBtn.addEventListener('click', function() { abrirModalCambioPassword(); });
    }

    if (togglePasswordActual) {
        togglePasswordActual.addEventListener('click', function() { alternarPassword(passwordActualInput, togglePasswordActual); });
    }

    if (cambioPasswordCancelar) {
        cambioPasswordCancelar.addEventListener('click', cerrarModalCambioPassword);
    }

    if (cambioPasswordForm) {
        cambioPasswordForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            const nueva = nuevaPasswordInput ? nuevaPasswordInput.value.trim() : '';
            const repetir = repetirPasswordInput ? repetirPasswordInput.value.trim() : '';
            const actual = passwordActualInput ? passwordActualInput.value : '';
            const necesitaReautenticar = !!(reautenticacionSection && !reautenticacionSection.classList.contains('hidden'));
            ocultarErrorCambioPassword();

            if (!nueva || !repetir) {
                mostrarErrorCambioPassword('Complete ambos campos.');
                return;
            }
            if (nueva.length < 6) {
                mostrarErrorCambioPassword('La nueva contraseña debe tener al menos 6 caracteres.');
                return;
            }
            if (nueva !== repetir) {
                mostrarErrorCambioPassword('Las contraseñas no coinciden.');
                return;
            }
            if (necesitaReautenticar && !actual) {
                mostrarErrorCambioPassword('Ingrese su contraseña actual.');
                if (passwordActualInput) {
                    try { passwordActualInput.focus(); } catch (e) {}
                }
                return;
            }

            const fbUser = fbAuth && fbAuth.currentUser ? fbAuth.currentUser : null;
            if (!fbUser || !currentUser) {
                mostrarErrorCambioPassword('Sesión no válida. Vuelva a iniciar sesión.');
                return;
            }

            if (cambioPasswordCambiar) cambioPasswordCambiar.disabled = true;
            try {
                if (necesitaReautenticar) {
                    if (!fbUser.email) throw new Error('El perfil no tiene un correo para reautenticar.');
                    const credencial = firebase.auth.EmailAuthProvider.credential(fbUser.email, actual);
                    await fbUser.reauthenticateWithCredential(credencial);
                }
                await fbUser.updatePassword(passwordFirebase(nueva));
                if (currentUser) currentUser.passwordCambiada = true;
                await registrarCambioPasswordEnNube(fbUser.uid);
                cerrarModalCambioPassword();
                showAppModal('Contraseña actualizada correctamente.\n\nYa puede continuar utilizando el sistema.');
            } catch (error) {
                console.error('Cambio de contraseña:', error);
                mostrarErrorCambioPassword(mensajeErrorCambioPassword(error));
                if (error && error.code === 'auth/requires-recent-login') mostrarReautenticacion();
            } finally {
                if (cambioPasswordCambiar) cambioPasswordCambiar.disabled = false;
            }
        });
    }
    
    if (auxiliarToggle && auxiliarList) {
        auxiliarToggle.addEventListener('click', function(e) {
            e.stopPropagation();
            if (currentUser) filtrarAutoEvaluacion(currentUser.nombre);
            auxiliarList.classList.toggle('hidden');
        });
    }
    
    if (auxiliarInput && auxiliarList) {
        auxiliarInput.addEventListener('input', function() {
            const filter = this.value.toLowerCase();
            const opciones = getAuxiliarOptions();
            auxiliarList.classList.remove('hidden');
            opciones.forEach(opt => {
                const text = opt.textContent.toLowerCase();
                if (text.includes(filter)) {
                    opt.classList.remove('hidden');
                } else {
                    opt.classList.add('hidden');
                }
            });
            if (auxiliarSelect && this.value !== auxiliarSelect.value) {
                const exact = Array.from(opciones).find(o => o.getAttribute('data-value') === this.value && o.getAttribute('aria-disabled') !== 'true' && !o.classList.contains('disabled-option'));
                if (exact) {
                    const nuevoAuxiliar = exact.getAttribute('data-value');
                    const cambioDeAuxiliar = auxiliarDeRespuestas && auxiliarDeRespuestas !== nuevoAuxiliar;
                    auxiliarSelect.value = nuevoAuxiliar;
                    auxiliarDeRespuestas = nuevoAuxiliar;
                    if (cambioDeAuxiliar) {
                        limpiarRespuestasEvaluacion();
                        calcularPuntaje();
                        actualizarProgresoAreas();
                    }
                } else {
                    auxiliarSelect.value = '';
                }
                actualizarEstadoEvaluacion();
                guardarBorradorEvaluacion();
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
    
    function esOpcionPropia(opt) {
        if (!opt || !currentUser) return false;
        const val = opt.getAttribute('data-value') || '';
        const uid = opt.getAttribute('data-uid') || '';
        return uid ? uid === currentUser.uid : val === currentUser.nombre;
    }

    function hayCompanerosPendientes() {
        if (!currentUser || esAdminPerfil(currentUser)) return true;
        const opciones = Array.from(getAuxiliarOptions()).filter(function(opt) {
            return !esOpcionPropia(opt);
        });
        if (!opciones.length) return true;
        return opciones.some(function(opt) {
            return opt.getAttribute('aria-disabled') !== 'true' && !opt.classList.contains('disabled-option');
        });
    }

    function abrirTodasLasAreas() {
        document.querySelectorAll('.competencia-section[data-section]').forEach(function(section) {
            const content = section.querySelector('.competencia-content');
            const arrow = section.querySelector('.competencia-arrow');
            if (!content) return;
            content.classList.remove('hidden');
            if (arrow) arrow.style.transform = 'rotate(0deg)';
        });
    }

    function aplicarEstadoSoloLecturaControles() {
        if (auxiliarInput) auxiliarInput.disabled = modoSoloLectura;
        if (auxiliarToggle) auxiliarToggle.disabled = modoSoloLectura;
        if (evaluacionAreasContainer) {
            evaluacionAreasContainer.querySelectorAll('.question-dropdown-btn').forEach(function(btn) {
                btn.disabled = modoSoloLectura;
                btn.classList.toggle('solo-lectura-bloqueado', modoSoloLectura);
            });
            evaluacionAreasContainer.querySelectorAll('.question-dropdown-option').forEach(function(op) {
                op.style.pointerEvents = modoSoloLectura ? 'none' : '';
                op.setAttribute('aria-disabled', modoSoloLectura ? 'true' : 'false');
            });
            evaluacionAreasContainer.querySelectorAll('input.question-score').forEach(function(input) {
                input.disabled = modoSoloLectura;
            });
        }
        if (guardarBtn) {
            guardarBtn.classList.toggle('hidden', modoSoloLectura);
            guardarBtn.disabled = modoSoloLectura;
        }
    }

    function activarSoloLectura() {
        if (modoSoloLectura) return;
        if (!evaluationPanel || evaluationPanel.classList.contains('hidden')) return;
        if (!currentUser || esAdminPerfil(currentUser)) return;
        if (hayCompanerosPendientes()) return;
        modoSoloLectura = true;
        auxiliarSeleccionadoConfirmado = '';
        auxiliarDeRespuestas = '';
        if (auxiliarSelect) auxiliarSelect.value = '';
        if (auxiliarInput) auxiliarInput.value = '';
        if (auxiliarList) auxiliarList.classList.add('hidden');
        limpiarRespuestasEvaluacion();
        abrirTodasLasAreas();
        actualizarEstadoEvaluacion();
    }

    function cerrarSoloLectura() {
        if (!modoSoloLectura) return;
        modoSoloLectura = false;
        if (auxiliarInput) auxiliarInput.value = '';
        if (auxiliarSelect) auxiliarSelect.value = '';
        actualizarEstadoEvaluacion();
    }

    function actualizarEstadoEvaluacion() {
        const seleccionado = auxiliarSelect && auxiliarSelect.value && auxiliarSelect.value.trim() !== '';
        if (modoSoloLectura) {
            auxiliarSeleccionadoConfirmado = '';
        } else if (seleccionado) {
            auxiliarSeleccionadoConfirmado = auxiliarSelect.value;
        } else if (!auxiliarSelect || !auxiliarSelect.value) {
            auxiliarSeleccionadoConfirmado = '';
        }
        const vistaAuxiliar = !!(evaluationPanel && !evaluationPanel.classList.contains('hidden') &&
            currentUser && !esAdminPerfil(currentUser));
        const completado = vistaAuxiliar && !hayCompanerosPendientes();
        const mostrarBanner = completado && !modoSoloLectura;
        if (seleccionarAuxiliarAviso) {
            seleccionarAuxiliarAviso.classList.toggle('hidden', modoSoloLectura || mostrarBanner || !!seleccionado);
        }
        if (evaluacionCompletaBanner) {
            evaluacionCompletaBanner.classList.toggle('hidden', !mostrarBanner);
        }
        if (soloLecturaBar) {
            soloLecturaBar.classList.toggle('hidden', !modoSoloLectura);
        }
        const formularioBloqueado = !seleccionado && !modoSoloLectura;
        if (evaluacionAreasContainer) {
            evaluacionAreasContainer.classList.toggle('opacity-50', formularioBloqueado);
            evaluacionAreasContainer.classList.toggle('pointer-events-none', formularioBloqueado);
            evaluacionAreasContainer.classList.toggle('select-none', formularioBloqueado);
        }
        if (evaluandoA) {
            evaluandoA.textContent = modoSoloLectura ? '' : (seleccionado ? ('Evaluando a: ' + auxiliarSelect.value) : '');
        }
        aplicarEstadoSoloLecturaControles();
    }

    // Limpia únicamente las calificaciones y deja el formulario como nuevo,
    // sin tocar el auxiliar seleccionado.
    function limpiarRespuestasEvaluacion() {
        document.querySelectorAll('.question-score').forEach(input => { input.value = ''; });
        document.querySelectorAll('.question-dropdown-text').forEach(span => {
            span.textContent = 'Seleccionar calificación';
        });
        document.querySelectorAll('.question-dropdown-option').forEach(op => op.classList.remove('selected'));
        document.querySelectorAll('.question-dropdown-menu').forEach(m => m.classList.add('hidden'));
        document.querySelectorAll('.question-dropdown-btn').forEach(b => b.setAttribute('aria-expanded', 'false'));
        document.querySelectorAll('.competencia-section[data-section]').forEach(function(section) {
            const content = section.querySelector('.competencia-content');
            const arrow = section.querySelector('.competencia-arrow');
            if (!content) return;
            content.classList.add('hidden');
            if (arrow) arrow.style.transform = 'rotate(-90deg)';
        });
    }

    // ===== Borrador local de la evaluación en curso =====
    // Guarda el avance de cada evaluador para que, tras el cierre automático de
    // sesión por inactividad dentro de la misma pestaña, pueda continuar donde
    // se quedó. Si la aplicación se cierra por completo, el borrador se descarta
    // al abrirla de nuevo.
    const BORRADOR_EVALUACION_KEY = 'scorelab_borrador_evaluacion_v1';

    function leerBorradoresEvaluacion() {
        try {
            const raw = localStorage.getItem(BORRADOR_EVALUACION_KEY);
            const datos = raw ? JSON.parse(raw) : null;
            return (datos && typeof datos === 'object') ? datos : {};
        } catch (e) {
            return {};
        }
    }

    function escribirBorradoresEvaluacion(borradores) {
        try {
            localStorage.setItem(BORRADOR_EVALUACION_KEY, JSON.stringify(borradores));
        } catch (e) {
            // Si el navegador bloquea localStorage, el sistema sigue funcionando sin borrador.
        }
    }

    function claveBorradorEvaluacion() {
        if (!currentUser || !currentUser.usuario) return null;
        if (ROLES_PERMITIDOS.indexOf(currentUser.rol) < 0 && !esAdminPerfil(currentUser)) return null;
        return String(currentUser.usuario).toUpperCase();
    }

    function eliminarBorradorEvaluacion() {
        const clave = claveBorradorEvaluacion();
        if (!clave) return;
        const borradores = leerBorradoresEvaluacion();
        if (Object.prototype.hasOwnProperty.call(borradores, clave)) {
            delete borradores[clave];
            escribirBorradoresEvaluacion(borradores);
        }
    }

    function guardarBorradorEvaluacion() {
        const clave = claveBorradorEvaluacion();
        if (!clave) return;

        const respuestas = {};
        document.querySelectorAll('.question-score').forEach(function(input) {
            if (input.name && input.value !== '' && input.value !== null && input.value !== undefined) {
                respuestas[input.name] = String(input.value);
            }
        });

        const secciones = {};
        document.querySelectorAll('.competencia-section[data-section]').forEach(function(section) {
            const content = section.querySelector('.competencia-content');
            secciones[section.getAttribute('data-section')] = !(content && content.classList.contains('hidden'));
        });

        const evaluado = auxiliarSelect ? auxiliarSelect.value : '';

        // Sin un auxiliar confirmado no se guarda el avance: evita mezclar las
        // respuestas de un auxiliar con la selección de otro.
        if (!evaluado) return;

        const borradores = leerBorradoresEvaluacion();
        borradores[clave] = {
            evaluado: evaluado,
            respuestas: respuestas,
            secciones: secciones,
            actualizado: new Date().toISOString()
        };
        escribirBorradoresEvaluacion(borradores);
    }

    function restaurarBorradorEvaluacion(intentos) {
        const numeroIntento = Number(intentos) || 0;
        if (!currentUser) return;
        const clave = claveBorradorEvaluacion();
        if (!clave) return;
        const borradores = leerBorradoresEvaluacion();
        const borrador = borradores[clave];
        if (!borrador || typeof borrador !== 'object') return;

        // Restaurar el auxiliar evaluado, siempre que siga disponible.
        if (borrador.evaluado && auxiliarSelect) {
            const opciones = Array.from(getAuxiliarOptions());
            const opcion = opciones.find(function(opt) {
                return opt.getAttribute('data-value') === borrador.evaluado;
            });
            const disponible = opcion &&
                opcion.getAttribute('aria-disabled') !== 'true' &&
                !opcion.classList.contains('disabled-option');
            // Tras el cierre por inactividad la lista de auxiliares todavía se
            // está cargando desde Firestore. No descartar el avance solo porque
            // la lista aún esté vacía: reintentar hasta que termine de cargar.
            if (!disponible && opciones.length === 0 && numeroIntento < 40) {
                setTimeout(function() {
                    restaurarBorradorEvaluacion(numeroIntento + 1);
                }, 150);
                return;
            }
            if (disponible) {
                auxiliarSelect.value = borrador.evaluado;
                if (auxiliarInput) auxiliarInput.value = borrador.evaluado;
                auxiliarSeleccionadoConfirmado = borrador.evaluado;
                auxiliarDeRespuestas = borrador.evaluado;
            } else {
                // Ya fue evaluado o el registro cambió: el borrador quedó obsoleto.
                eliminarBorradorEvaluacion();
                return;
            }
        }

        // Restaurar calificaciones y el texto visible de cada selector.
        const respuestas = borrador.respuestas || {};
        Object.keys(respuestas).forEach(function(name) {
            const input = document.querySelector('input.question-score[name="' + name + '"]');
            if (!input) return;
            const valor = String(respuestas[name]);
            input.value = valor;
            const btn = document.querySelector('.question-dropdown-btn[data-question="' + name + '"]');
            if (!btn) return;
            const menu = btn.nextElementSibling;
            const opcion = menu ? menu.querySelector('.question-dropdown-option[data-value="' + valor + '"]') : null;
            const span = btn.querySelector('.question-dropdown-text');
            if (span && opcion) {
                span.textContent = opcion.textContent;
                opcion.classList.add('selected');
            }
        });

        // Restaurar las áreas abiertas o contraídas.
        const secciones = borrador.secciones || {};
        document.querySelectorAll('.competencia-section[data-section]').forEach(function(section) {
            const key = section.getAttribute('data-section');
            if (!Object.prototype.hasOwnProperty.call(secciones, key)) return;
            const content = section.querySelector('.competencia-content');
            const arrow = section.querySelector('.competencia-arrow');
            if (!content) return;
            if (secciones[key]) {
                content.classList.remove('hidden');
                if (arrow) arrow.style.transform = 'rotate(0deg)';
            } else {
                content.classList.add('hidden');
                if (arrow) arrow.style.transform = 'rotate(-90deg)';
            }
        });

        calcularPuntaje();
        actualizarProgresoAreas();
        actualizarEstadoEvaluacion();
    }

    // Guardado defensivo al salir o al ocultarse la pestaña (móviles).
    window.addEventListener('pagehide', guardarBorradorEvaluacion);
    document.addEventListener('visibilitychange', function() {
        if (document.visibilityState === 'hidden') guardarBorradorEvaluacion();
    });
    
    if (auxiliarOptionsList) {
        auxiliarOptionsList.addEventListener('click', function(e) {
            const opt = e.target && e.target.closest ? e.target.closest('.auxiliar-option') : null;
            if (!opt) return;
            if (opt.getAttribute('aria-disabled') === 'true' || opt.classList.contains('disabled-option')) return;
            const val = opt.getAttribute('data-value');
            const cambioDeAuxiliar = auxiliarDeRespuestas && auxiliarDeRespuestas !== val;
            auxiliarDeRespuestas = val;
            if (auxiliarInput) auxiliarInput.value = val;
            if (auxiliarSelect) auxiliarSelect.value = val;
            if (auxiliarList) auxiliarList.classList.add('hidden');
            // Al evaluar a otra persona, las calificaciones anteriores se descartan.
            if (cambioDeAuxiliar) limpiarRespuestasEvaluacion();
            calcularPuntaje();
            actualizarProgresoAreas();
            actualizarEstadoEvaluacion();
            guardarBorradorEvaluacion();
        });
    }
    
    document.addEventListener('click', function(e) {
        const dropdown = document.getElementById('auxiliarDropdown');
        if (dropdown && !dropdown.contains(e.target)) {
            if (auxiliarList) auxiliarList.classList.add('hidden');
        }
    });
    
    // Se declaran aquí, antes de setTheme(), porque ésta llama a
    // actualizarProgresoAreas() durante el arranque y 'let' más abajo
    // provocaría un ReferenceError por zona muerta temporal (TDZ).
    let catalogoCache = null;
    let catalogoDocExiste = false;
    let syncCatalogoActiva = false;
    let unsubscribeCatalogo = null;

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
    
    function esUsuarioActivo(u) {
        return !!u && u.activo === true && u.eliminado !== true && !u.reemplazadoPor;
    }

    function esAdminPerfil(u) {
        return !!u && (u.rol === ROL_ADMIN || u.esAdmin === true);
    }

    function contarAdminsActivos() {
        return usuariosCache.filter(function(u) { return esAdminPerfil(u) && esUsuarioActivo(u); }).length;
    }

    function evaluacionYaRegistrada(evaluador, evaluado, periodo) {
        if (!evaluador || !evaluado) return false;
        const usuarioEvaluador = normalizarUsuario(evaluador.usuario);
        const registroEvaluado = normalizarRegistro(evaluado.registro);
        const nombreEvaluador = (evaluador.nombre || '').trim();
        const nombreEvaluado = (evaluado.nombre || '').trim();
        return getEvaluaciones().some(function(ev) {
            if (periodoDeEvaluacion(ev) !== periodo) return false;
            const evUsuario = normalizarUsuario(ev.evaluadorUsuario || '');
            const evRegistro = normalizarRegistro(ev.evaluadoRegistro || '');
            const mismoEvaluador = (evaluador.uid && ev.evaluadorUid === evaluador.uid)
                || (usuarioEvaluador && evUsuario && evUsuario === usuarioEvaluador)
                || (nombreEvaluador && (ev.evaluador || '').trim() === nombreEvaluador);
            if (!mismoEvaluador) return false;
            return (registroEvaluado && evRegistro && evRegistro === registroEvaluado)
                || (evaluado.uid && ev.evaluadoUid === evaluado.uid)
                || (ev.evaluado || '').trim() === nombreEvaluado;
        });
    }

    function filtrarAutoEvaluacion(nombreUsuario) {
        const evaluaciones = getEvaluaciones();
        const periodo = periodoActual();
        const evaluador = currentUser || { uid: null, usuario: '', nombre: (nombreUsuario || '') };
        getAuxiliarOptions().forEach(opt => {
            const val = opt.getAttribute('data-value') || '';
            const uid = opt.getAttribute('data-uid') || '';
            const registro = opt.getAttribute('data-registro') || '';
            const esYo = esOpcionPropia(opt);
            const yaEvaluado = evaluacionYaRegistrada(evaluador, { uid: uid, registro: registro, nombre: val }, periodo);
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
        actualizarEstadoEvaluacion();
    }

    function escaparHtml(valor) {
        return String(valor == null ? '' : valor)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function reconstruirRosters() {
        AUXILIARES_ROSTER = usuariosCache
            .filter(function(u) { return esUsuarioActivo(u) && !esAdminPerfil(u); })
            .map(function(u) {
                return { uid: u.uid, nombre: u.nombre, registro: u.registro, rol: u.rol, usuario: u.usuario, carrera: carreraEfectiva(u) };
            })
            .sort(function(a, b) { return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }); });

        EVALUADORES_ROSTER = usuariosCache
            .filter(function(u) { return esUsuarioActivo(u); })
            .map(function(u) {
                return { uid: u.uid, nombre: u.nombre, registro: u.registro, rol: u.rol, usuario: u.usuario };
            })
            .sort(function(a, b) { return a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }); });

        actualizarVistaGestion();
    }

    function renderAuxiliarOptions() {
        if (!auxiliarOptionsList) return;
        const valorActual = auxiliarSelect ? auxiliarSelect.value : '';
        auxiliarOptionsList.innerHTML = AUXILIARES_ROSTER.map(function(aux) {
            return '<div class="auxiliar-option px-4 py-2 cursor-pointer hover:bg-red-600/10 text-primary" data-value="' +
                escaparHtml(aux.nombre) + '" data-uid="' + escaparHtml(aux.uid) + '" data-registro="' + escaparHtml(aux.registro || '') + '">' +
                escaparHtml(aux.nombre) + '</div>';
        }).join('');

        if (valorActual && AUXILIARES_ROSTER.some(function(a) { return a.nombre === valorActual; })) {
            if (auxiliarSelect) auxiliarSelect.value = valorActual;
            if (auxiliarInput) auxiliarInput.value = valorActual;
        } else if (valorActual) {
            if (auxiliarSelect) auxiliarSelect.value = '';
            if (auxiliarInput) auxiliarInput.value = '';
            auxiliarDeRespuestas = '';
        }
        filtrarAutoEvaluacion(currentUser ? currentUser.nombre : '');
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
            iniciarSyncUsuarios();
            iniciarSyncEvaluaciones();
            iniciarSyncCatalogo();
            iniciarSyncGestion();
            reiniciarTemporizadorInactividad();
            return;
        }
        modoSoloLectura = false;
        aplicarEstadoSoloLecturaControles();
        currentUser = user;
        if (loginError) loginError.classList.add('hidden');
        actualizarVistaGestion();

        if (esAdminPerfil(user)) {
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
            renderAuxiliarOptions();
            filtrarAutoEvaluacion(user.nombre);
        }

        if (loginForm) loginForm.reset();
        restablecerCampoPassword(loginPasswordInput, togglePassword);
        iniciarSyncUsuarios();
        iniciarSyncEvaluaciones();
        iniciarSyncCatalogo();
        iniciarSyncGestion();
        iniciarWatchPerfilPropio();
        if (!permitirRestaurarBorrador) {
            // Primera sesión de esta apertura: se descarta el avance anterior.
            eliminarBorradorEvaluacion();
            permitirRestaurarBorrador = true;
        }
        restaurarBorradorEvaluacion();
        reiniciarTemporizadorInactividad();
        mostrarCambioPasswordSiCorresponde();
    }

    function volverAlLogin() {
        detenerTemporizadorInactividad();
        detenerSyncUsuarios();
        detenerSyncEvaluaciones();
        detenerSyncCatalogo();
        detenerSyncGestion();
        detenerWatchPerfilPropio();
        currentUser = null;
        modoSoloLectura = false;
        aplicarEstadoSoloLecturaControles();
        cerrarModalCambioPassword();
        cerrarModalUsuario();
        cerrarModalResetPassword();
        if (evaluationPanel) evaluationPanel.classList.add('hidden');
        if (adminDashboard) adminDashboard.classList.add('hidden');
        if (loginScreen) loginScreen.classList.remove('hidden');
        restablecerCampoPassword(loginPasswordInput, togglePassword);
        if (userWelcome) userWelcome.textContent = '';
        if (adminWelcome) adminWelcome.textContent = '';
        if (auxiliarInput) auxiliarInput.value = '';
        if (auxiliarSelect) auxiliarSelect.value = '';
        if (auxiliarOptionsList) auxiliarOptionsList.innerHTML = '';
        usuariosCache = [];
        AUXILIARES_ROSTER = [];
        EVALUADORES_ROSTER = [];
        if (auxiliarList) auxiliarList.classList.add('hidden');
        limpiarEvaluacion();
        cerrarMenuMovil();
    }

    async function cerrarSesion() {
        detenerTemporizadorInactividad();
        try {
            if (fbAuth) await fbAuth.signOut();
        } catch (error) {
            console.error('Cerrar sesión:', error);
        }
        volverAlLogin();
    }

    // Cierre inmediato cuando el perfil propio deja de estar disponible
    // (eliminación lógica o desactivación hecha por el Jefe en otra pestaña).
    async function cerrarSesionForzada(mensaje) {
        try {
            if (fbAuth) await fbAuth.signOut();
        } catch (error) {
            console.error('Cerrar sesión forzado:', error);
        }
        volverAlLogin();
        showAppModal(mensaje);
    }

    async function cargarPerfilPorUid(uid) {
        if (!fbDb || !uid) return null;
        const snap = await fbDb.collection('usuarios').doc(uid).get();
        if (!snap.exists) return null;
        const data = snap.data() || {};
        return Object.assign({}, data, {
            uid: uid,
            usuario: normalizarUsuario(data.usuario),
            nombre: nombreLimpio(data.nombre),
            apellido: nombreLimpio(data.apellido),
            nombrePila: nombreLimpio(data.nombrePila),
            registro: normalizarRegistro(data.registro),
            rol: data.rol || 'Auxiliar',
            carrera: String(data.carrera == null ? '' : data.carrera).trim(),
            activo: data.activo === true,
            eliminado: data.eliminado === true,
            passwordCambiada: data.passwordCambiada === true
        });
    }

    function mensajeCuentaNoDisponible() {
        return 'La cuenta se encuentra desactivada o no está disponible. Contacte al Jefe de Laboratorio.';
    }

    if (loginForm) {
        loginForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            const usuarioInput = document.getElementById('usuario');
            const passwordInput = document.getElementById('password');
            const usuario = normalizarUsuario(usuarioInput ? usuarioInput.value : '');
            const password = String(passwordInput ? passwordInput.value : '').trim();

            if (!usuario || !password) {
                mostrarErrorLogin('Complete el usuario y la contraseña.');
                return;
            }
            if (!fbAuth || !fbDb) {
                mostrarErrorLogin('Firebase no está disponible. Verifique su conexión.');
                return;
            }

            const submitBtn = loginForm.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.disabled = true;
            loginEnProceso = true;
            try {
                const loginSnap = await fbDb.collection('login').doc(usuarioDocId(usuario)).get();
                if (!loginSnap.exists) {
                    mostrarErrorLogin('Usuario / Registro o contraseña incorrectos');
                    return;
                }
                const loginData = loginSnap.data() || {};
                if (loginData.activo === false || loginData.eliminado === true) {
                    mostrarErrorLogin(mensajeCuentaNoDisponible());
                    return;
                }
                if (!loginData.email) {
                    mostrarErrorLogin('Usuario / Registro o contraseña incorrectos');
                    return;
                }

                // Asegura que la sesión no quede guardada antes de iniciar.
                await (window.fbAuthPersistenceReady || Promise.resolve());
                const credencial = await fbAuth.signInWithEmailAndPassword(
                    loginData.email,
                    passwordFirebase(password)
                );
                const perfil = await cargarPerfilPorUid(credencial.user.uid);
                const coincide = perfil
                    && perfil.usuario === usuario
                    && perfil.activo === true
                    && perfil.eliminado !== true
                    && !perfil.reemplazadoPor;
                if (!coincide) {
                    try { await fbAuth.signOut(); } catch (err) {}
                    mostrarErrorLogin(mensajeCuentaNoDisponible());
                    return;
                }

                // Aunque la cuenta ya tuviera la bandera en true, si se ingresó
                // con la clave de entrega se marca el cambio como pendiente.
                if (esPasswordInicial(password)) {
                    perfil.passwordCambiada = false;
                    try {
                        await fbDb.collection('usuarios').doc(credencial.user.uid).set({
                            passwordCambiada: false,
                            actualizado: firebase.firestore.FieldValue.serverTimestamp()
                        }, { merge: true });
                    } catch (e) {
                        console.warn('No se pudo marcar el cambio de contraseña como pendiente:', e);
                    }
                }
                entrarComo(perfil);
            } catch (error) {
                console.error('Inicio de sesión:', error);
                mostrarErrorLogin(mensajeErrorAuth(error));
            } finally {
                loginEnProceso = false;
                if (submitBtn) submitBtn.disabled = false;
            }
        });
    }

    // Reacciona a los cambios de sesión (inicio/cierre). Con la persistencia
    // desactivada, al abrir o recargar la página no se reutiliza ninguna sesión.
    if (fbAuth) {
        fbAuth.languageCode = 'es';
        const persistenciaLista = window.fbAuthPersistenceReady || Promise.resolve();
        persistenciaLista.then(function() {
            fbAuth.onAuthStateChanged(async function(fbUser) {
                if (!fbUser) {
                    if (currentUser) volverAlLogin();
                    return;
                }
                if (currentUser || loginEnProceso) return;
                try {
                    const perfil = await cargarPerfilPorUid(fbUser.uid);
                    if (!perfil || perfil.activo !== true || perfil.eliminado === true || perfil.reemplazadoPor) {
                        await fbAuth.signOut();
                        return;
                    }
                    entrarComo(perfil);
                } catch (error) {
                    console.warn('No se pudo resolver la sesión:', error);
                    try { await fbAuth.signOut(); } catch (err) {}
                }
            });
        });
    }
    
    if (logoutBtn) logoutBtn.addEventListener('click', cerrarSesion);
    if (logoutBtnAdmin) logoutBtnAdmin.addEventListener('click', cerrarSesion);
    
    const navInicio = document.getElementById('navInicio');
    const navEvaluados = document.getElementById('navEvaluados');
    const navProgreso = document.getElementById('navProgreso');
    const navReportes = document.getElementById('navReportes');
    const navUsuarios = document.getElementById('navUsuarios');
    const navGestionUsuarios = document.getElementById('navGestionUsuarios');
    const navConfigurar = document.getElementById('navConfigurar');
    const navPreguntas = document.getElementById('navPreguntas');
    const adminInicioSection = document.getElementById('adminInicioSection');
    const adminEvaluadosSection = document.getElementById('adminEvaluadosSection');
    const adminProgresoSection = document.getElementById('adminProgresoSection');
    const adminReportesSection = document.getElementById('adminReportesSection');
    const adminUsuariosSection = document.getElementById('adminUsuariosSection');
    const adminGestionUsuariosSection = document.getElementById('adminGestionUsuariosSection');
    const adminConfigurarSection = document.getElementById('adminConfigurarSection');
    const adminPreguntasSection = document.getElementById('adminPreguntasSection');
    const configAreasContainer = document.getElementById('configAreasContainer');
    const configNuevaAreaForm = document.getElementById('configNuevaAreaForm');
    const configNuevaAreaTitulo = document.getElementById('configNuevaAreaTitulo');
    const configCatalogoResumen = document.getElementById('configCatalogoResumen');
    const configCatalogoError = document.getElementById('configCatalogoError');
    const catalogoModal = document.getElementById('catalogoModal');
    const catalogoForm = document.getElementById('catalogoForm');
    const catalogoModalTitle = document.getElementById('catalogoModalTitle');
    const catalogoModalSubtitle = document.getElementById('catalogoModalSubtitle');
    const catalogoTextoLabel = document.getElementById('catalogoTextoLabel');
    const catalogoTexto = document.getElementById('catalogoTexto');
    const catalogoFormError = document.getElementById('catalogoFormError');
    const catalogoCancelar = document.getElementById('catalogoCancelar');
    const catalogoGuardar = document.getElementById('catalogoGuardar');
    let catalogoEditando = null;
    const adminTitle = document.getElementById('adminTitle');
    const totalAuxiliaresCard = document.getElementById('totalAuxiliaresCard');
    const evaluadosCard = document.getElementById('evaluadosCard');
    const promedioGeneralCard = document.getElementById('promedioGeneralCard');
    const evaluadosTableBody = document.getElementById('evaluadosTableBody');
    const evaluadosCount = document.getElementById('evaluadosCount');
    const totalAuxiliaresCount = document.getElementById('totalAuxiliaresCount');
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
    const gestionUsuariosTableBody = document.getElementById('gestionUsuariosTableBody');
    const gestionBuscar = document.getElementById('gestionBuscar');
    const gestionFiltroRol = document.getElementById('gestionFiltroRol');
    const gestionFiltroEstado = document.getElementById('gestionFiltroEstado');
    const progresoEvaluadoresContainer = document.getElementById('progresoEvaluadoresContainer');
    const seleccionarAuxiliarAviso = document.getElementById('seleccionarAuxiliarAviso');
    const evaluacionCompletaBanner = document.getElementById('evaluacionCompletaBanner');
    const verPreguntasBtn = document.getElementById('verPreguntasBtn');
    const soloLecturaBar = document.getElementById('soloLecturaBar');
    const cerrarSoloLecturaBtn = document.getElementById('cerrarSoloLecturaBtn');
    let reporteGlobalAuxiliarSeleccionado = '';
    let reportePreguntasAuxiliarSeleccionado = '';
    let filtroEvaluadoValor = '';
    let filtroEvaluadorValor = '';
    let filtroEvaluadosTexto = '';
    const evaluacionAreasContainer = document.getElementById('evaluacionAreasContainer');
    const evaluandoA = document.getElementById('evaluandoA');

    // ===== Menú lateral móvil (drawer) =====
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const mobileMenuClose = document.getElementById('mobileMenuClose');
    const mobileMenuOverlay = document.getElementById('mobileMenuOverlay');
    const adminSidebar = document.getElementById('adminSidebar');

    function esVistaMovil() {
        return window.matchMedia('(max-width: 768px)').matches;
    }

    function abrirMenuMovil() {
        if (!adminSidebar || !esVistaMovil()) return;
        adminSidebar.classList.add('is-open');
        if (mobileMenuOverlay) mobileMenuOverlay.classList.add('is-open');
        if (mobileMenuBtn) {
            mobileMenuBtn.classList.add('menu-btn-hidden');
            mobileMenuBtn.setAttribute('aria-expanded', 'true');
        }
        document.body.classList.add('mobile-menu-open');
    }

    function cerrarMenuMovil() {
        if (adminSidebar) adminSidebar.classList.remove('is-open');
        if (mobileMenuOverlay) mobileMenuOverlay.classList.remove('is-open');
        if (mobileMenuBtn) {
            mobileMenuBtn.classList.remove('menu-btn-hidden');
            mobileMenuBtn.setAttribute('aria-expanded', 'false');
        }
        document.body.classList.remove('mobile-menu-open');
    }

    function alternarMenuMovil() {
        if (!adminSidebar) return;
        if (adminSidebar.classList.contains('is-open')) {
            cerrarMenuMovil();
        } else {
            abrirMenuMovil();
        }
    }

    if (mobileMenuBtn) mobileMenuBtn.addEventListener('click', alternarMenuMovil);
    if (mobileMenuClose) mobileMenuClose.addEventListener('click', cerrarMenuMovil);
    if (mobileMenuOverlay) mobileMenuOverlay.addEventListener('click', cerrarMenuMovil);
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') cerrarMenuMovil();
    });
    window.addEventListener('resize', function() {
        if (!esVistaMovil()) cerrarMenuMovil();
    });

    function showAdminSection(section) {
        [navInicio, navEvaluados, navProgreso, navReportes, navPreguntas, navUsuarios, navGestionUsuarios, navConfigurar].forEach(n => n && n.classList.remove('active'));
        [adminInicioSection, adminEvaluadosSection, adminProgresoSection, adminReportesSection, adminPreguntasSection, adminUsuariosSection, adminGestionUsuariosSection, adminConfigurarSection].forEach(s => s && s.classList.add('hidden'));
        if (section === 'inicio') {
            if (navInicio) navInicio.classList.add('active');
            if (adminInicioSection) adminInicioSection.classList.remove('hidden');
            if (adminTitle) adminTitle.textContent = 'Laboratorio de Sistemas y Redes';
            migrarGestionFirestore();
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
        } else if (section === 'gestion') {
            if (!currentUser || !esAdminPerfil(currentUser)) return;
            if (navGestionUsuarios) navGestionUsuarios.classList.add('active');
            if (adminGestionUsuariosSection) adminGestionUsuariosSection.classList.remove('hidden');
            if (adminTitle) adminTitle.textContent = 'Gestión de Usuarios';
            renderUsuariosAdmin();
        } else if (section === 'configurar') {
            if (!currentUser || !esAdminPerfil(currentUser)) return;
            if (navConfigurar) navConfigurar.classList.add('active');
            if (adminConfigurarSection) adminConfigurarSection.classList.remove('hidden');
            if (adminTitle) adminTitle.textContent = 'Configurar Preguntas';
            if (!catalogoDocExiste) sembrarCatalogoFirestore();
            renderConfiguracionCatalogo();
            actualizarVistaGestion();
        }
        cerrarMenuMovil();
    }

    if (navInicio) navInicio.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('inicio'); });
    if (navEvaluados) navEvaluados.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('evaluados'); });
    if (navProgreso) navProgreso.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('progreso'); });
    if (navReportes) navReportes.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('reportes'); });
    if (navPreguntas) navPreguntas.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('preguntas'); });
    if (navUsuarios) navUsuarios.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('auxiliares'); });
    if (navGestionUsuarios) navGestionUsuarios.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('gestion'); });
    if (navConfigurar) navConfigurar.addEventListener('click', function(e) { e.preventDefault(); showAdminSection('configurar'); });
    if (totalAuxiliaresCard) totalAuxiliaresCard.addEventListener('click', function() { showAdminSection('auxiliares'); });
    if (evaluadosCard) evaluadosCard.addEventListener('click', function() { showAdminSection('evaluados'); });
    if (promedioGeneralCard) promedioGeneralCard.addEventListener('click', function() { showAdminSection('reportes'); });

    // Cerrar el drawer móvil al usar el menú, exportar o cerrar sesión.
    const navExportarBtn = document.getElementById('navExportar');
    if (navExportarBtn) navExportarBtn.addEventListener('click', cerrarMenuMovil);
    if (logoutBtnAdmin) logoutBtnAdmin.addEventListener('click', cerrarMenuMovil);
    
    const CALIFICACIONES = {
        1: 'No demuestra la competencia o requiere mejora urgente.',
        2: 'Demuestra la competencia de forma inconsistente.',
        3: 'Cumple satisfactoriamente con el estándar esperado.',
        4: 'Supera las expectativas habituales en su trabajo.',
        5: 'Es un referente o modelo a seguir en la organización.'
    };

    function textoCalificacion(valor) {
        const n = Number(valor);
        return CALIFICACIONES[n] ? (n + ' = ' + CALIFICACIONES[n]) : 'Seleccionar calificación';
    }

    // Reconstruye el cuestionario completo desde el catálogo de Firestore,
    // conservando las respuestas y el estado de los acordeones en curso.
    function renderizarFormularioEvaluacion() {
        if (!evaluacionAreasContainer) return;
        const respuestasPrevias = {};
        const seccionesPrevias = {};
        evaluacionAreasContainer.querySelectorAll('input.question-score').forEach(function(input) {
            if (input.name && input.value !== '') respuestasPrevias[input.name] = input.value;
        });
        evaluacionAreasContainer.querySelectorAll('.competencia-section[data-section]').forEach(function(section) {
            const content = section.querySelector('.competencia-content');
            seccionesPrevias[section.getAttribute('data-section')] = !(content && content.classList.contains('hidden'));
        });

        const opcionesHtml = [1, 2, 3, 4, 5].map(function(n) {
            return `<div class="question-dropdown-option px-3 py-2 cursor-pointer text-sm text-primary" data-value="${n}">${textoCalificacion(n)}</div>`;
        }).join('');

        const html = catalogoAreas().map(function(area, ai) {
            const total = area.preguntas.length;
            const bloques = Array.from({ length: total }, function(_, i) {
                return `<span class="area-progress-block w-4 h-2 rounded-sm border" data-area="${escaparHtml(area.key)}" data-index="${i + 1}" style="border-color: var(--border-color); background: transparent;"></span>`;
            }).join('');
            const filas = area.preguntas.map(function(pregunta, pi) {
                const id = escaparHtml(pregunta.id);
                const valor = respuestasPrevias[pregunta.id] || '';
                return `<div class="criteria-row rounded-lg p-4">
                    <div class="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                        <div class="flex-1 min-w-0">
                            <p class="text-primary text-sm break-words">${pi + 1}. ${escaparHtml(pregunta.texto)}</p>
                        </div>
                        <div class="relative w-full md:w-72 flex-shrink-0">
                            <button type="button" class="question-dropdown-btn w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left text-sm" data-question="${id}" aria-haspopup="listbox" aria-expanded="false">
                                <span class="question-dropdown-text">${textoCalificacion(valor)}</span>
                                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                            </button>
                            <div class="question-dropdown-menu hidden absolute z-50 w-full mt-1 rounded-lg" role="listbox">${opcionesHtml}</div>
                            <input type="hidden" class="question-score" name="${id}" value="${escaparHtml(valor)}">
                        </div>
                    </div>
                </div>`;
            }).join('');
            const abierta = (modoSoloLectura || seccionesPrevias[area.key]) ? '' : ' hidden';
            return `<div class="mb-6 competencia-section" data-section="${escaparHtml(area.key)}">
                <button type="button" class="competencia-header flex items-center justify-between w-full text-left mb-2">
                    <div class="flex items-center gap-3 flex-wrap">
                        <h3 class="text-lg font-semibold text-red-600">${ai + 1}. ${escaparHtml(area.titulo)}</h3>
                        <span class="area-progress-text text-xs text-muted" data-area="${escaparHtml(area.key)}">0 de ${total}</span>
                        <div class="flex gap-1" aria-hidden="true">${bloques}</div>
                        <span class="area-score-badge hidden text-xs font-semibold px-2 py-0.5 rounded border" data-area="${escaparHtml(area.key)}" aria-hidden="true" style="border-color: rgba(220,38,38,0.5); background: rgba(220,38,38,0.08); color: var(--text-primary);">Promedio: 0.0 / 5.0</span>
                    </div>
                    <svg class="competencia-arrow w-5 h-5 text-red-600 transition-transform duration-200 flex-shrink-0" style="transform: rotate(-90deg);" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                </button>
                <p class="area-validation-msg text-xs mb-3 area-validation-alert" data-area="${escaparHtml(area.key)}">Faltan ${total} preguntas por responder en esta área.</p>
                <div class="competencia-content space-y-3${abierta}">${filas}</div>
            </div>`;
        }).join('');
        evaluacionAreasContainer.innerHTML = html;
        aplicarEstadoSoloLecturaControles();
    }

    function actualizarProgresoAreas() {
        catalogoAreas().forEach(function(area) {
            const key = area.key;
            const total = area.preguntas.length;
            let answered = 0;
            let suma = 0;
            area.preguntas.forEach(function(pregunta) {
                const input = document.querySelector('input.question-score[name="' + CSS.escape(pregunta.id) + '"]');
                if (input && input.value && input.value !== '') {
                    answered++;
                    suma += parseInt(input.value, 10);
                }
            });
            const promedioArea = answered > 0 ? (suma / answered) : 0;
            const textEl = document.querySelector('.area-progress-text[data-area="' + CSS.escape(key) + '"]');
            if (textEl) textEl.textContent = answered + ' de ' + total;
            const scoreEl = document.querySelector('.area-score-badge[data-area="' + CSS.escape(key) + '"]');
            if (scoreEl) scoreEl.textContent = 'Promedio: ' + promedioArea.toFixed(1) + ' / 5.0';
            const isDark = (document.documentElement.getAttribute('data-theme') || 'dark') !== 'light';
            const blocks = document.querySelectorAll('.area-progress-block[data-area="' + CSS.escape(key) + '"]');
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
            const msgEl = document.querySelector('.area-validation-msg[data-area="' + CSS.escape(key) + '"]');
            if (msgEl) {
                if (total > 0 && answered === total) {
                    msgEl.textContent = 'Área completa.';
                    msgEl.className = 'area-validation-msg text-xs mb-3 text-emerald-500';
                } else {
                    const faltan = total - answered;
                    msgEl.textContent = faltan === 1 ? 'Falta 1 pregunta por responder en esta área.' : 'Faltan ' + faltan + ' preguntas por responder en esta área.';
                    msgEl.className = 'area-validation-msg text-xs mb-3 area-validation-alert';
                }
            }
        });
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
    
    // Delegación de eventos: el cuestionario se regenera desde Firestore, por
    // lo que los botones no existen al cargar la página y requieren un listener
    // único en el contenedor.
    if (evaluacionAreasContainer) {
        evaluacionAreasContainer.addEventListener('click', function(e) {
            if (modoSoloLectura) {
                const opcionBloqueada = e.target.closest('.question-dropdown-option');
                const botonBloqueado = e.target.closest('.question-dropdown-btn');
                if (opcionBloqueada || botonBloqueado) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
            }
            const opcion = e.target.closest('.question-dropdown-option');
            if (opcion) {
                e.stopPropagation();
                const menu = opcion.closest('.question-dropdown-menu');
                if (!menu) return;
                const boton = menu.previousElementSibling;
                const input = menu.nextElementSibling;
                const textSpan = boton && boton.querySelector('.question-dropdown-text');
                if (textSpan) textSpan.textContent = textoCalificacion(opcion.getAttribute('data-value'));
                if (menu) {
                    menu.querySelectorAll('.question-dropdown-option').forEach(function(item) {
                        item.classList.toggle('selected', item === opcion);
                    });
                }
                if (boton) boton.setAttribute('aria-expanded', 'false');
                let areaKey = null;
                let wasEmpty = false;
                if (input && input.classList.contains('question-score')) {
                    wasEmpty = !input.value || input.value === '';
                    input.value = opcion.getAttribute('data-value');
                    if (input.name) areaKey = String(input.name).split('_')[0];
                }
                menu.classList.add('hidden');
                calcularPuntaje();
                actualizarProgresoAreas();
                if (areaKey && wasEmpty) {
                    const area = catalogoAreas().find(function(a) { return a.key === areaKey; });
                    const total = area ? area.preguntas.length : 0;
                    let answered = 0;
                    if (area) area.preguntas.forEach(function(p) {
                        const inp = document.querySelector('input.question-score[name="' + CSS.escape(p.id) + '"]');
                        if (inp && inp.value !== '') answered++;
                    });
                    if (total > 0 && answered === total) {
                        const section = document.querySelector('.competencia-section[data-section="' + CSS.escape(areaKey) + '"]');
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
                guardarBorradorEvaluacion();
                return;
            }

            const botonNota = e.target.closest('.question-dropdown-btn');
            if (botonNota) {
                e.stopPropagation();
                const menu = botonNota.nextElementSibling;
                if (menu && menu.classList.contains('question-dropdown-menu')) {
                    document.querySelectorAll('.question-dropdown-menu').forEach(function(m) {
                        if (m !== menu) {
                            m.classList.add('hidden');
                            const otroBoton = m.previousElementSibling;
                            if (otroBoton) otroBoton.setAttribute('aria-expanded', 'false');
                        }
                    });
                    menu.classList.toggle('hidden');
                    botonNota.setAttribute('aria-expanded', menu.classList.contains('hidden') ? 'false' : 'true');
                }
                return;
            }

            const header = e.target.closest('.competencia-header');
            if (header) {
                const section = header.closest('.competencia-section');
                if (!section) return;
                const content = section.querySelector('.competencia-content');
                const arrow = section.querySelector('.competencia-arrow');
                if (!content) return;
                if (content.classList.contains('hidden')) {
                    content.classList.remove('hidden');
                    if (arrow) arrow.style.transform = 'rotate(0deg)';
                } else {
                    content.classList.add('hidden');
                    if (arrow) arrow.style.transform = 'rotate(-90deg)';
                }
                guardarBorradorEvaluacion();
            }
        });
    }
    
    document.addEventListener('click', function(e) {
        if (!e.target.closest('.question-dropdown-btn') && !e.target.closest('.question-dropdown-menu')) {
            document.querySelectorAll('.question-dropdown-menu').forEach(m => m.classList.add('hidden'));
            document.querySelectorAll('.question-dropdown-btn').forEach(b => b.setAttribute('aria-expanded', 'false'));
        }
    });
    
    if (auxiliarSelect) auxiliarSelect.addEventListener('change', function() {
        calcularPuntaje();
        guardarBorradorEvaluacion();
    });
    
    // El estado inicial del formulario se genera con el catálogo de respaldo;
    // onSnapshot lo reemplaza en cuanto Firestore responde.
    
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
            evaluadoUid: registro.evaluadoUid || null,
            evaluadoRegistro: registro.evaluadoRegistro || '',
            evaluador: registro.evaluador || '',
            evaluadorUsuario: registro.evaluadorUsuario || '',
            evaluadorRol: registro.evaluadorRol || '',
            promedio: Number(registro.promedio) || 0,
            fecha: registro.fecha || new Date().toISOString(),
            areas: registro.areas || {},
            respuestas: registro.respuestas || {},
            periodo: registro.periodo || periodoActual(),
            clave: registro.clave || '',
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
            renderUsuariosAdmin();
            if (currentUser) filtrarAutoEvaluacion(currentUser.nombre);
        }, function(error) {
            console.error('Firestore onSnapshot:', error);
            if (error && (error.code === 'permission-denied' || /permission/i.test(error.message || ''))) {
                cerrarSesionForzada('Su cuenta ya no tiene acceso al sistema. Su sesión se ha cerrado.');
                return;
            }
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
    
    function mapearUsuarioDoc(doc) {
        const data = doc.data() || {};
        return Object.assign({}, data, {
            uid: doc.id,
            usuario: normalizarUsuario(data.usuario),
            nombre: nombreLimpio(data.nombre),
            apellido: nombreLimpio(data.apellido),
            nombrePila: nombreLimpio(data.nombrePila),
            registro: normalizarRegistro(data.registro),
            rol: data.rol || 'Auxiliar',
            carrera: String(data.carrera == null ? '' : data.carrera).trim(),
            activo: data.activo === true,
            eliminado: data.eliminado === true,
            passwordCambiada: data.passwordCambiada === true,
            esAdmin: data.rol === ROL_ADMIN || data.esAdmin === true
        });
    }

    function iniciarSyncUsuarios() {
        if (!fbDb || syncUsuariosActiva) return;
        syncUsuariosActiva = true;
        unsubscribeUsuarios = fbDb.collection('usuarios').onSnapshot(function(snapshot) {
            usuariosCache = snapshot.docs.map(mapearUsuarioDoc);
            reconstruirRosters();
            if (currentUser) {
                const propio = usuariosCache.find(function(u) { return u.uid === currentUser.uid; });
                if (propio) {
                    currentUser = Object.assign({}, currentUser, propio);
                    if (propio.eliminado === true || propio.activo !== true) {
                        cerrarSesionForzada('Su cuenta ha sido desactivada o eliminada por el Jefe de Laboratorio. Su sesión se ha cerrado.');
                        return;
                    }
                }
            }
            renderAuxiliarOptions();
            poblarReportePreguntasSelector();
            poblarSelectorReporteGlobal();
            poblarFiltrosEvaluados();
            renderEvaluados();
            renderUsuariosAdmin();
        }, function(error) {
            console.error('Firestore usuarios onSnapshot:', error);
        });
    }

    function detenerSyncUsuarios() {
        if (unsubscribeUsuarios) {
            try { unsubscribeUsuarios(); } catch (e) {}
            unsubscribeUsuarios = null;
        }
        syncUsuariosActiva = false;
        usuariosCache = [];
        AUXILIARES_ROSTER = [];
        EVALUADORES_ROSTER = [];
    }

    // Vigilancia del perfil propio: a diferencia del listado completo, este
    // documento sigue siendo legible aunque la cuenta haya sido eliminada.
    // Permite cerrar la sesión en tiempo real en otra pestaña o dispositivo.
    function iniciarWatchPerfilPropio() {
        if (!fbDb || !currentUser || unsubscribePerfilPropio) return;
        const uid = currentUser.uid;
        unsubscribePerfilPropio = fbDb.collection('usuarios').doc(uid).onSnapshot(function(doc) {
            const data = doc.data() || {};
            if (data.activo !== true || data.eliminado === true || data.reemplazadoPor) {
                cerrarSesionForzada('Su cuenta ha sido desactivada o eliminada por el Jefe de Laboratorio. Su sesión se ha cerrado.');
            }
        }, function(error) {
            console.error('Watch perfil propio:', error);
            cerrarSesionForzada('Su cuenta ya no tiene acceso al sistema. Su sesión se ha cerrado.');
        });
    }

    function detenerWatchPerfilPropio() {
        if (unsubscribePerfilPropio) {
            try { unsubscribePerfilPropio(); } catch (e) {}
            unsubscribePerfilPropio = null;
        }
    }

    const PRIMER_NOMBRE_EVALUADOR = {
        "Ajhuacho Calizaya Annel Nagely": "Annel",
        "Antezana Piedra Wilber": "Wilber",
        "Choque Ortiz Jhony": "Jhony",
        "Fuentes Suarez Diego Andy": "Diego",
        "Jaldin Huanca Raiban": "Raiban",
        "Leigue Mecacho Lucas Leonardo": "Lucas",
        "Leigue Menacho Lucas Leonardo": "Lucas",
        "Mejia Lazarte Christian Emanuel": "Christian",
        "Morales Veizaga Sabrina Isabel": "Sabrina",
        "Ochoa Cardozo Juan Saul": "Juan",
        "Ruiz Diaz Carlos Sebastian": "Carlos",
        "Valencia Villca Linda Helen": "Linda",
        "Veizaga Justiniano Gonzalo Joaquin": "Gonzalo",
        "Ing. Ruddy Choque Churata": "Ruddy"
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
        // El administrador no evalúa auxiliares: se excluye solo de esta matriz.
        const evaluadores = EVALUADORES_ROSTER.filter(function(u) { return !esAdminPerfil(u); });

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
            bodyHtml += `<tr class="matriz-area-row"><td colspan="${colSpan}" class="py-2 px-3 font-semibold text-red-600 text-sm" style="background: var(--bg-secondary); border-top: 1px solid var(--border-color); border-bottom: 1px solid var(--border-color);">${area.titulo}</td></tr>`;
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
                    const pn = primerNombreEvaluador(aux.nombre);
                    return `<td class="text-center ${cls} py-1.5 px-1 text-sm" data-label="${pn}" style="${evalColStyle}">${val}</td>`;
                }).join('');
                bodyHtml += `<tr class="border-b" style="border-color: var(--border-color);">` +
                    `<td class="text-center text-secondary py-1.5 px-1 text-sm" data-label="N°" style="width:36px; min-width:36px; max-width:36px;">${idx + 1}</td>` +
                    `<td class="text-primary py-1.5 px-2 text-sm" data-label="Pregunta" style="min-width:180px; max-width:420px; word-break: break-word;">${textoLimpio}</td>` +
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
        const u = usuariosCache.find(function(x) { return x.nombre === n; });
        if (u) return u.rol;
        if (n === 'ADMIN') return ROL_ADMIN;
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
            if (!porAuxiliar[key]) {
                const areasIniciales = {};
                catalogoAreas().forEach(function(area) { areasIniciales[area.key] = { s: 0, c: 0 }; });
                porAuxiliar[key] = { count: 0, total: 0, areas: areasIniciales };
            }
            const acc = porAuxiliar[key];
            acc.count += 1;
            acc.total += Number(ev.promedio) || 0;
            if (ev.areas && typeof ev.areas === 'object') {
                catalogoAreas().forEach(function(area) {
                    const a = area.key;
                    if (!acc.areas[a]) acc.areas[a] = { s: 0, c: 0 };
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

    // Índice auxiliar: registro universitario -> estadísticas. Permite conservar
    // el historial visible aunque el Jefe corrija el nombre completo del usuario.
    function estadisticasPorRegistro(evaluaciones) {
        const porRegistro = {};
        evaluaciones.forEach(function(ev) {
            const reg = normalizarRegistro(ev.evaluadoRegistro || '');
            if (!reg) return;
            if (!porRegistro[reg]) porRegistro[reg] = { count: 0, total: 0 };
            porRegistro[reg].count += 1;
            porRegistro[reg].total += Number(ev.promedio) || 0;
        });
        return porRegistro;
    }

    function statsDeUsuario(stats, statsReg, usuario) {
        const vacio = { count: 0, total: 0 };
        if (!usuario) return vacio;
        if (usuario.nombre && stats[usuario.nombre]) return stats[usuario.nombre];
        return statsReg[normalizarRegistro(usuario.registro || '')] || vacio;
    }

    function resolverPromediosAreas(st) {
        const claves = catalogoAreas().map(function(area) { return area.key; });
        const vacias = {};
        claves.forEach(function(k) { vacias[k] = '0.00'; });
        if (!st || st.count === 0) {
            return { areas: vacias, general: '0.00' };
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
        return catalogoAreas().map(function(area) {
            return {
                key: area.key,
                titulo: area.titulo,
                items: area.preguntas.map(function(pregunta) {
                    return { id: pregunta.id, texto: pregunta.texto };
                })
            };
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
        if (totalAuxiliaresCount) totalAuxiliaresCount.textContent = String(AUXILIARES_ROSTER.length);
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
            const statsReg = estadisticasPorRegistro(evaluaciones);
            consolidadosTableBody.innerHTML = AUXILIARES_ROSTER.map(aux => {
                const st = statsDeUsuario(stats, statsReg, aux);
                const promedioFinal = st.count > 0 ? (st.total / st.count).toFixed(2) : '0.00';
                return `<tr class="border-b" style="border-color: var(--border-color);"><td class="text-primary py-3 px-4">${aux.nombre}</td><td class="text-center text-secondary font-semibold py-3 px-4">${promedioFinal}</td><td class="text-center text-secondary py-3 px-4">${st.count}</td><td class="text-center text-secondary py-3 px-4">${aux.rol}</td></tr>`;
            }).join('');
        }

        renderReporteGlobalMatriz(evaluaciones);

        renderAuxiliaresTabla(evaluaciones);
        renderUsuariosAdmin();

        renderProgresoEvaluadores(evaluaciones);
        renderReportePreguntas(evaluaciones);
    }

    function nombreCompletoUsuario(u) {
        const nombre = String(u.nombre || '').trim();
        const apellido = String(u.apellido || '').trim();
        if (!nombre) return apellido || '—';
        if (!apellido || nombre.indexOf(apellido) >= 0) return nombre;
        return (nombre + ' ' + apellido).trim();
    }

    function formatearFechaAuditoria(valor) {
        if (!valor) return '—';
        let fecha = valor;
        if (valor.toDate && typeof valor.toDate === 'function') fecha = valor.toDate();
        if (!(fecha instanceof Date)) fecha = new Date(fecha);
        if (isNaN(fecha.getTime())) return '—';
        return fecha.toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' });
    }

    function renderUsuariosAdmin() {
        if (!gestionUsuariosTableBody) return;
        const evaluaciones = getEvaluaciones();
        const stats = agregarEstadisticas(evaluaciones);
        const statsReg = estadisticasPorRegistro(evaluaciones);
        const texto = String(gestionBuscar ? gestionBuscar.value : '').trim().toLowerCase();
        const rolFiltro = gestionFiltroRol ? gestionFiltroRol.value : '';
        const estadoFiltro = gestionFiltroEstado ? gestionFiltroEstado.value : '';

        const soloEliminados = estadoFiltro === 'eliminados';
        const usuarios = usuariosCache
            .filter(function(u) {
                return soloEliminados
                    ? (u.eliminado === true)
                    : (u.eliminado !== true && !u.reemplazadoPor);
            })
            .filter(function(u) {
                if (rolFiltro && u.rol !== rolFiltro) return false;
                const activo = esUsuarioActivo(u);
                if (estadoFiltro === 'activos' && !activo) return false;
                if (estadoFiltro === 'inactivos' && activo) return false;
                if (!texto) return true;
                return [u.nombre, u.apellido, nombreCompletoUsuario(u), u.registro, u.usuario, u.rol]
                    .some(function(valor) { return String(valor || '').toLowerCase().indexOf(texto) >= 0; });
            })
            .sort(function(a, b) {
                return nombreCompletoUsuario(a).localeCompare(nombreCompletoUsuario(b), 'es', { sensitivity: 'base' });
            });

        if (usuarios.length === 0) {
            gestionUsuariosTableBody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-6 px-4">No hay usuarios que coincidan con la búsqueda o los filtros.</td></tr>';
            return;
        }

        gestionUsuariosTableBody.innerHTML = usuarios.map(function(u, idx) {
            const st = statsDeUsuario(stats, statsReg, u);
            const promedio = st.count > 0 ? (st.total / st.count).toFixed(2) : '0.00';
            const esAdminUser = esAdminPerfil(u);
            const activo = esUsuarioActivo(u);
            const cuentaHtml = u.eliminado === true
                ? '<span class="text-xs font-semibold text-red-500">Eliminada</span>' +
                  '<br><span class="text-[10px] text-muted">' +
                    escaparHtml(formatearFechaAuditoria(u.eliminadoEn)) +
                    ' · ' + escaparHtml(u.eliminadoPorNombre || u.eliminadoPorUsuario || u.eliminadoPor || '—') +
                  '</span>'
                : (esAdminUser
                    ? '<span class="text-xs font-semibold text-red-500">Jefe de Laboratorio</span>'
                    : (activo
                        ? '<span class="text-xs font-semibold text-emerald-500">Activa</span>'
                        : '<span class="text-xs font-semibold text-amber-500">Inactiva</span>'));
            const evaluacionHtml = st.count > 0
                ? '<span class="text-xs text-secondary">' + st.count + ' evaluación(es)<br><span class="font-semibold text-primary">Prom. ' + promedio + '</span></span>'
                : '<span class="text-xs text-muted">Sin evaluaciones</span>';
            const acciones = (esAdminUser && u.eliminado !== true && !u.reemplazadoPor)
                ? '<button type="button" class="btn-accion-usuario w-full px-3 py-1.5 rounded-md text-xs font-medium border" data-accion="cambiar-password-admin" data-uid="' + escaparHtml(u.uid) + '" style="background: var(--bg-secondary); border-color: var(--border-color); color: var(--text-primary); max-width: 20rem;">Cambiar contraseña admin</button>'
                : (u.eliminado === true
                    ? '<span class="text-muted text-xs">Sin acciones</span>'
                    : '<div class="flex items-center justify-center gap-1.5 flex-wrap">' +
                    '<button type="button" class="btn-accion-usuario px-2.5 py-1.5 rounded-md text-xs font-medium border" data-accion="editar" data-uid="' + escaparHtml(u.uid) + '" style="background: var(--bg-secondary); border-color: var(--border-color); color: var(--text-primary);">Editar</button>' +
                    '<button type="button" class="btn-accion-usuario px-2.5 py-1.5 rounded-md text-xs font-medium border" data-accion="reset" data-uid="' + escaparHtml(u.uid) + '" style="background: var(--bg-secondary); border-color: var(--border-color); color: var(--text-primary);">Restablecer</button>' +
                    (activo
                        ? '<button type="button" class="btn-accion-usuario px-2.5 py-1.5 rounded-md text-xs font-medium border" data-accion="desactivar" data-uid="' + escaparHtml(u.uid) + '" style="background: rgba(245, 158, 11, 0.1); border-color: rgba(245, 158, 11, 0.5); color: #f59e0b;">Desactivar</button>'
                        : '<button type="button" class="btn-accion-usuario px-2.5 py-1.5 rounded-md text-xs font-medium border" data-accion="reactivar" data-uid="' + escaparHtml(u.uid) + '" style="background: rgba(16, 185, 129, 0.1); border-color: rgba(16, 185, 129, 0.5); color: #10b981;">Reactivar</button>') +
                    '<button type="button" class="btn-accion-usuario px-2.5 py-1.5 rounded-md text-xs font-medium border" data-accion="eliminar" data-uid="' + escaparHtml(u.uid) + '" style="background: rgba(220, 38, 38, 0.12); border-color: rgba(220, 38, 38, 0.55); color: #ef4444;">Eliminar</button>' +
                '</div>');

            return '<tr class="border-b" style="border-color: var(--border-color);' + (activo ? '' : ' opacity: 0.65;') + '">' +
                '<td class="text-center text-secondary py-3 px-3">' + (idx + 1) + '</td>' +
                '<td class="text-primary py-3 px-3">' + escaparHtml(nombreCompletoUsuario(u)) + '</td>' +
                '<td class="text-center text-secondary py-3 px-3">' + escaparHtml(u.registro || '—') + '</td>' +
                '<td class="text-center text-secondary py-3 px-3">' + escaparHtml(u.rol) + '</td>' +
                '<td class="text-center py-3 px-3">' + cuentaHtml + '</td>' +
                '<td class="text-center py-3 px-3">' + evaluacionHtml + '</td>' +
                '<td class="text-center py-3 px-3">' + acciones + '</td>' +
            '</tr>';
        }).join('');

        gestionUsuariosTableBody.querySelectorAll('.btn-accion-usuario').forEach(function(btn) {
            btn.addEventListener('click', function() {
                manejarAccionUsuario(this.getAttribute('data-accion'), this.getAttribute('data-uid'));
            });
        });
    }

    function renderAuxiliaresTabla(evaluaciones) {
        if (!auxiliaresTableBody) return;
        const stats = agregarEstadisticas(evaluaciones);
        auxiliaresTableBody.innerHTML = AUXILIARES_ROSTER.map(function(aux, idx) {
            const st = stats[aux.nombre] || { count: 0, total: 0 };
            const promedio = st.count > 0 ? (st.total / st.count).toFixed(2) : '0.00';
            return '<tr class="border-b" style="border-color: var(--border-color);">' +
                '<td class="text-center text-secondary py-3 px-4">' + (idx + 1) + '</td>' +
                '<td class="text-primary py-3 px-4">' + escaparHtml(aux.nombre) + '</td>' +
                '<td class="text-left text-secondary py-3 px-4">' + escaparHtml(aux.carrera || carreraEfectiva(aux)) + '</td>' +
                '<td class="text-center text-secondary py-3 px-4">' + escaparHtml(aux.registro || '—') + '</td>' +
                '<td class="text-center text-secondary py-3 px-4">' + escaparHtml(aux.rol) + '</td>' +
                '<td class="text-center text-secondary py-3 px-4">' + st.count + '</td>' +
                '<td class="text-center text-secondary font-semibold py-3 px-4">' + promedio + '</td>' +
            '</tr>';
        }).join('');
    }

    function renderProgresoEvaluadores(evaluaciones) {
        if (!progresoEvaluadoresContainer) return;
        const totalObjetivo = AUXILIARES_ROSTER.length;
        const rosterNombres = new Set(AUXILIARES_ROSTER.map(a => a.nombre));
        const porEvaluador = {};
        EVALUADORES_ROSTER.forEach(aux => { porEvaluador[aux.nombre] = []; });
        evaluaciones.forEach(ev => {
            const evaluador = (ev.evaluador || '').trim();
            if (!evaluador) return;
            if (!porEvaluador[evaluador]) porEvaluador[evaluador] = [];
            porEvaluador[evaluador].push(ev);
        });

        progresoEvaluadoresContainer.innerHTML = EVALUADORES_ROSTER.map(aux => {
            const registros = (porEvaluador[aux.nombre] || []).slice().sort((a, b) => (a.evaluado || '').localeCompare((b.evaluado || ''), 'es', { sensitivity: 'base' }));
            const evaluadosUnicos = new Set(registros.map(r => (r.evaluado || '').trim()).filter(n => n && rosterNombres.has(n)));
            let completados = evaluadosUnicos.size;
            if (completados > totalObjetivo) completados = totalObjetivo;
            const faltan = Math.max(0, totalObjetivo - completados);
            const pct = totalObjetivo > 0 ? Math.round((completados / totalObjetivo) * 100) : 0;
            const completo = completados >= totalObjetivo;
            const msg = completo
                ? `<p class="text-emerald-500 text-sm font-medium">Proceso de evaluación completado (${completados}/${totalObjetivo})</p>`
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

    // ============================================================
    // Exportación a Excel (.xlsx) — SheetJS 0.18.5 + estilos
    // ============================================================
    function excelNombreHoja(nombre, usados) {
        let base = primerNombreEvaluador(nombre) || 'Auxiliar';
        base = String(base).replace(/[\\\/\?\*\[\]:]/g, '').trim().slice(0, 28) || 'Auxiliar';
        let hoja = base;
        let n = 2;
        while (usados.has(hoja.toLowerCase())) {
            hoja = (base.slice(0, 25) + ' ' + n).trim();
            n += 1;
        }
        usados.add(hoja.toLowerCase());
        return hoja;
    }

    // Catálogo canónico del cuestionario. Se usa para exportar siempre las
    // mismas 25 preguntas, sin depender de que el formulario esté visible en el DOM.
    const EXCEL_AREAS = [
        {
            key: "p1",
            titulo: "LIDERAZGO",
            preguntas: [
                "Involucra, motiva e inspira al equipo de trabajo hacia el logro de los objetivos colectivos.",
                "Comparte tareas y responsabilidades de manera equitativa y acorde a las capacidades del personal.",
                "Transmite confianza y firmeza al asumir el liderazgo y tomar decisiones oportunas.",
                "Guía, orienta y promueve activamente el desarrollo profesional del equipo a su cargo.",
                "Fomenta un clima laboral de respeto, colaboración y alto desempeño dentro del grupo."
            ]
        },
        {
            key: "p2",
            titulo: "TRABAJO EN EQUIPO",
            preguntas: [
                "Muestra disposición para colaborar, compartir información y trabajar coordinadamente con sus pares.",
                "Demuestra empatía, apertura y efectividad en la prevención y resolución de conflictos.",
                "Aporta ideas constructivas e impulsa la participación inclusiva dentro del equipo.",
                "Prioriza el beneficio y cumplimiento de los objetivos colectivos por encima de los individuales.",
                "Brinda apoyo de forma proactiva a sus compañeros ante momentos de alta carga o contingencias."
            ]
        },
        {
            key: "p3",
            titulo: "COMUNICACIÓN",
            preguntas: [
                "Transmite ideas, instrucciones e información verbal o escrita con claridad, orden y asertividad.",
                "Acepta y aprovecha la retroalimentación constructiva para fortalecer su desempeño cotidiano.",
                "Adapta su lenguaje y tono comunicativo al interactuar con distintas audiencias o niveles directivos.",
                "Mantiene informados a sus pares y superiores sobre avances, imprevistos o bloqueos de sus tareas.",
                "Demuestra escucha activa y respeto por los puntos de vista de los demás antes de emitir opinión."
            ]
        },
        {
            key: "p4",
            titulo: "INICIATIVA Y PROACTIVIDAD",
            preguntas: [
                "Propone soluciones, ideas de mejora o innovaciones operativas sin necesidad de requerimiento previo.",
                "Anticipa posibles contingencias, obstáculos o retrasos actuando con criterio preventivo.",
                "Asume nuevas responsabilidades o proyectos adicionales con disposición y compromiso.",
                "Muestra dinamismo y autogestión para optimizar tiempos, metodologías y recursos de trabajo.",
                "Demuestra actitud de autosuperación y aprendizaje continuo sin requerir supervisión constante."
            ]
        },
        {
            key: "p5",
            titulo: "RESOLUCIÓN DE PROBLEMAS",
            preguntas: [
                "Analiza con precisión y método la causa raíz de los problemas o desviaciones en su trabajo.",
                "Evalúa alternativas de solución ponderando su factibilidad, costo, tiempo e impacto operativo.",
                "Aplica creatividad, criterio lógico y sentido común para afrontar situaciones complejas.",
                "Implementa soluciones de manera ágil, eficiente y oportuna ante imprevistos o emergencias.",
                "Monitorea los resultados de las decisiones aplicadas para asegurar su efectividad y prevenir reincidencias."
            ]
        }
    ];

    // ------------------------------------------------------------
    // Catálogo dinámico: Firestore es la fuente de verdad. EXCEL_AREAS
    // se conserva únicamente como respaldo si la lectura falla.
    // Documento: configuracion/cuestionario
    // ------------------------------------------------------------
    function normalizarAreasCatalogo(areas) {
        if (!Array.isArray(areas) || areas.length === 0) return null;
        const resultado = areas.map(function(area, ai) {
            const key = String((area && area.key) || ('p' + (ai + 1)));
            const titulo = String((area && area.titulo) || ('ÁREA ' + (ai + 1)));
            const preguntas = (Array.isArray(area && area.preguntas) ? area.preguntas : [])
                .map(function(pregunta, pi) {
                    if (typeof pregunta === 'string') {
                        return { id: key + '_' + (pi + 1), texto: pregunta };
                    }
                    const id = String((pregunta && pregunta.id) || (key + '_' + (pi + 1)));
                    const texto = String((pregunta && pregunta.texto) || '');
                    return { id: id, texto: texto };
                })
                .filter(function(pregunta) { return pregunta.texto.trim().length > 0; });
            return { key: key, titulo: titulo, preguntas: preguntas };
        });
        return resultado.length ? resultado : null;
    }

    // El respaldo local se asigna aquí, ya después de EXCEL_AREAS.
    catalogoCache = normalizarAreasCatalogo(EXCEL_AREAS);

    function catalogoAreas() {
        return catalogoCache || [];
    }

    function alCambiarCatalogo() {
        try {
            renderizarFormularioEvaluacion();
            actualizarProgresoAreas();
            calcularPuntaje();
            renderEvaluados();
            if (adminConfigurarSection && !adminConfigurarSection.classList.contains('hidden')) {
                renderConfiguracionCatalogo();
            }
        } catch (error) {
            console.warn('Error al refrescar el catálogo de preguntas:', error);
        }
    }

    function aplicarSnapshotCatalogo(snap) {
        catalogoDocExiste = snap.exists;
        if (snap.exists) {
            const norm = normalizarAreasCatalogo((snap.data() || {}).areas);
            if (norm) catalogoCache = norm;
        }
        alCambiarCatalogo();
    }

    function aplicarSnapshotGestion(snap) {
        const valor = snap.exists ? normalizarGestion((snap.data() || {}).gestion) : null;
        gestionDocExiste = !!snap.exists && !!valor;
        gestionCache = valor || GESTION_POR_DEFECTO;
        actualizarVistaGestion();
    }

    function iniciarSyncGestion() {
        if (!fbDb || syncGestionActiva) return;
        syncGestionActiva = true;
        const ref = fbDb.collection('configuracion').doc('gestion');
        unsubscribeGestion = ref.onSnapshot(aplicarSnapshotGestion, function(error) {
            console.warn('No se pudo escuchar configuracion/gestion:', error);
            // Si el canal de escucha falla, se carga al menos el valor actual.
            ref.get().then(aplicarSnapshotGestion).catch(function(err) {
                console.warn('No se pudo leer configuracion/gestion:', err);
                // Se conserva el último valor conocido (o el valor por defecto).
                gestionDocExiste = false;
                actualizarVistaGestion();
            });
        });
    }

    function detenerSyncGestion() {
        if (unsubscribeGestion) {
            try { unsubscribeGestion(); } catch (e) {}
        }
        unsubscribeGestion = null;
        syncGestionActiva = false;
    }

    function iniciarSyncCatalogo() {
        if (!fbDb || syncCatalogoActiva) return;
        syncCatalogoActiva = true;
        const ref = fbDb.collection('configuracion').doc('cuestionario');
        unsubscribeCatalogo = ref.onSnapshot(aplicarSnapshotCatalogo, function(error) {
            console.warn('No se pudo escuchar configuracion/cuestionario:', error);
            // Si el canal de escucha no está disponible (red, proxy o sesión),
            // se carga al menos una vez mediante una lectura puntual.
            ref.get().then(aplicarSnapshotCatalogo).catch(function(err) {
                console.warn('No se pudo leer configuracion/cuestionario:', err);
                catalogoDocExiste = false;
                alCambiarCatalogo();
            });
        });
    }

    function detenerSyncCatalogo() {
        if (unsubscribeCatalogo) {
            try { unsubscribeCatalogo(); } catch (e) {}
        }
        unsubscribeCatalogo = null;
        syncCatalogoActiva = false;
    }

    function excelCatalogo() {
        return catalogoAreas().map(function(area) {
            return {
                key: area.key,
                titulo: area.titulo,
                items: area.preguntas.map(function(pregunta) {
                    return { id: pregunta.id, texto: pregunta.texto };
                })
            };
        });
    }

    const EXCEL_COLOR = {
        rojo: "8B0000",
        rojoBrillante: "DC2626",
        rojoOscuro: "5B0000",
        negro: "1A1A1A",
        grisOscuro: "222222",
        blanco: "FFFFFF",
        grisClaro: "F3F4F6",
        borde: "D1D5DB",
        texto: "000000",
        textoSuave: "6B7280",
        rojoSuave: "FDE8E8",
        bordeRojoSuave: "E5B4B4",
        ambarSuave: "FFF7ED",
        verde: "065F46",
        verdeOscuro: "064E3B",
        ambar: "92400E",
        ambarOscuro: "78350F"
    };

    function excelBorde(estilo, color) {
        const lado = function() {
            return { style: estilo || "thin", color: { rgb: color || EXCEL_COLOR.borde } };
        };
        return { top: lado(), bottom: lado(), left: lado(), right: lado() };
    }

    const EXCEL_ESTILOS = {
        titulo: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 16 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.rojo } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.rojoOscuro)
        },
        subtitulo: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.negro } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.grisOscuro)
        },
        encabezado: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.rojo } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.rojoOscuro)
        },
        encabezadoAux: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 8 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.rojo } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.rojoOscuro)
        },
        seccion: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.negro } },
            alignment: { horizontal: "left", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.grisOscuro)
        },
        seccionRoja: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.rojoBrillante }, sz: 11 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.negro } },
            alignment: { horizontal: "left", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.grisOscuro)
        },
        etiqueta: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.negro } },
            alignment: { horizontal: "right", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.grisOscuro)
        },
        filtroEtiqueta: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.negro } },
            alignment: { horizontal: "left", vertical: "center" },
            border: excelBorde("thin", EXCEL_COLOR.grisOscuro)
        },
        texto: {
            font: { color: { rgb: EXCEL_COLOR.texto }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.blanco } },
            alignment: { horizontal: "left", vertical: "center", wrapText: true },
            border: excelBorde()
        },
        textoAlt: {
            font: { color: { rgb: EXCEL_COLOR.texto }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.grisClaro } },
            alignment: { horizontal: "left", vertical: "center", wrapText: true },
            border: excelBorde()
        },
        dato: {
            font: { color: { rgb: EXCEL_COLOR.texto }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.blanco } },
            alignment: { horizontal: "center", vertical: "center" },
            border: excelBorde()
        },
        datoAlt: {
            font: { color: { rgb: EXCEL_COLOR.texto }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.grisClaro } },
            alignment: { horizontal: "center", vertical: "center" },
            border: excelBorde()
        },
        numero: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.texto }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.blanco } },
            alignment: { horizontal: "center", vertical: "center" },
            border: excelBorde(),
            numFmt: "0.00"
        },
        datoCero: {
            font: { color: { rgb: EXCEL_COLOR.textoSuave }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.blanco } },
            alignment: { horizontal: "center", vertical: "center" },
            border: excelBorde(),
            numFmt: "0.00"
        },
        numeroAlt: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.texto }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.grisClaro } },
            alignment: { horizontal: "center", vertical: "center" },
            border: excelBorde(),
            numFmt: "0.00"
        },
        datoCeroAlt: {
            font: { color: { rgb: EXCEL_COLOR.textoSuave }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.grisClaro } },
            alignment: { horizontal: "center", vertical: "center" },
            border: excelBorde(),
            numFmt: "0.00"
        },
        total: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 11 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.rojo } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.rojoOscuro),
            numFmt: "0.00"
        },
        promedioArea: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.rojo }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.rojoSuave } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.bordeRojoSuave),
            numFmt: "0.00"
        },
        selector: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.rojo }, sz: 12 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.ambarSuave } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true },
            border: excelBorde("medium", EXCEL_COLOR.rojo)
        },
        nota: {
            font: { italic: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 9 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.negro } },
            alignment: { horizontal: "left", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.grisOscuro)
        },
        estadoOk: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.verde } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.verdeOscuro)
        },
        estadoAlerta: {
            font: { bold: true, color: { rgb: EXCEL_COLOR.blanco }, sz: 10 },
            fill: { patternType: "solid", fgColor: { rgb: EXCEL_COLOR.ambar } },
            alignment: { horizontal: "center", vertical: "center", wrapText: true },
            border: excelBorde("thin", EXCEL_COLOR.ambarOscuro)
        }
    };

    function excelCelda(ws, fila, columna, valor, estilo, opciones) {
        const opts = opciones || {};
        const addr = XLSX.utils.encode_cell({ r: fila, c: columna });
        let celda;
        if (opts.formula) {
            // En OOXML la fórmula se guarda sin el signo "=" inicial.
            celda = { f: String(opts.formula).replace(/^=/, "") };
            celda.t = opts.tipo || "n";
            if (valor !== undefined && valor !== null) celda.v = valor;
        } else if (typeof valor === "number" && isFinite(valor)) {
            celda = { t: "n", v: valor };
        } else {
            celda = { t: "s", v: (valor == null ? "" : String(valor)) };
        }
        if (opts.formato) celda.z = opts.formato;
        if (estilo) celda.s = estilo;
        ws[addr] = celda;
        return celda;
    }

    function excelCombinar(ws, f1, c1, f2, c2, estilo) {
        if (!ws["!merges"]) ws["!merges"] = [];
        ws["!merges"].push({ s: { r: f1, c: c1 }, e: { r: f2, c: c2 } });
        for (let r = f1; r <= f2; r++) {
            for (let c = c1; c <= c2; c++) {
                const addr = XLSX.utils.encode_cell({ r: r, c: c });
                if (!ws[addr]) ws[addr] = { t: "s", v: "" };
                if (estilo) ws[addr].s = estilo;
            }
        }
    }

    function excelTextoPregunta(texto) {
        return String(texto == null ? "" : texto).replace(/^\s*\d+\.\s*/, "").trim();
    }

    function excelTituloArea(titulo) {
        return excelTextoPregunta(titulo).toUpperCase();
    }

    // ===== Normalización y auditoría de documentos de Firestore =====
    // Los documentos históricos pueden tener el nombre del evaluador/evaluado
    // en distintos campos (evaluador, evaluadorUsuario, evaluadorNombre,
    // correo, etc.). Estas funciones centralizan la comparación para que un
    // cambio de nombre no deje evaluaciones sin exportar.
    function excelClaveTexto(valor) {
        return String(valor == null ? "" : valor)
            .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    }

    function excelPrimerNombreClave(valor) {
        return excelClaveTexto(primerNombreEvaluador(nombreLimpio(valor)));
    }

    function excelValorFecha(valor) {
        if (!valor) return 0;
        if (typeof valor.toMillis === "function") return valor.toMillis();
        if (typeof valor.toDate === "function") return valor.toDate().getTime();
        if (typeof valor === "object" && typeof valor.seconds === "number") {
            return valor.seconds * 1000 + Math.floor((valor.nanoseconds || 0) / 1e6);
        }
        const fecha = Date.parse(valor);
        return isNaN(fecha) ? 0 : fecha;
    }

    const CAMPOS_EVALUACION_CONOCIDOS = [
        "id", "evaluado", "evaluadoUid", "evaluadoRegistro", "evaluadoNombre",
        "evaluadoUsuario", "evaluadoCorreo", "evaluadoEmail", "evaluadoNombrePila",
        "evaluador", "evaluadorUid", "evaluadorUsuario", "evaluadorRol",
        "evaluadorRegistro", "evaluadorCorreo", "evaluadorEmail", "evaluadorNombre",
        "evaluadorNombrePila", "promedio", "fecha", "areas", "respuestas",
        "periodo", "clave", "creadoEn", "actualizadoEn"
    ];

    function excelNotasValidas(respuestas) {
        const resultado = {};
        const fuente = respuestas && typeof respuestas === "object" ? respuestas : {};
        Object.keys(fuente).forEach(function(id) {
            const numero = Number(fuente[id]);
            if (Number.isInteger(numero) && numero >= 1 && numero <= 5) resultado[id] = numero;
        });
        return resultado;
    }

    // Auditoría: deja en consola los campos reales de cada documento y avisa
    // cuando aparece un campo nuevo, una nota fuera de 1..5 o un nombre que no
    // se pudo cruzar con la lista de auxiliares. No modifica los datos.
    function excelAuditarEvaluaciones(evaluaciones, auxiliares) {
        const resumen = { total: evaluaciones.length, sinNotas: 0, camposNuevos: {}, sinEvaluador: 0, sinEvaluado: 0 };
        console.groupCollapsed("%c[ScoreLab Excel] Auditoría de evaluaciones (" + evaluaciones.length + " documentos)", "color:#e31e4a;font-weight:bold");
        evaluaciones.forEach(function(ev, indice) {
            const campos = Object.keys(ev || {});
            const nuevos = campos.filter(function(c) { return CAMPOS_EVALUACION_CONOCIDOS.indexOf(c) < 0; });
            const notas = excelNotasValidas(ev.respuestas);
            const evaluador = excelResolverAuxiliar(ev, "evaluador", auxiliares);
            const evaluado = excelResolverAuxiliar(ev, "evaluado", auxiliares);
            if (!Object.keys(notas).length) resumen.sinNotas += 1;
            if (!evaluador) resumen.sinEvaluador += 1;
            if (!evaluado) resumen.sinEvaluado += 1;
            nuevos.forEach(function(c) { resumen.camposNuevos[c] = (resumen.camposNuevos[c] || 0) + 1; });
            console.log("#" + (indice + 1), {
                id: ev.id,
                evaluador: ev.evaluador || ev.evaluadorNombre || ev.evaluadorUsuario || "(sin campo)",
                evaluado: ev.evaluado || ev.evaluadoNombre || ev.evaluadoRegistro || "(sin campo)",
                periodo: ev.periodo || "(sin campo)",
                notasValidas: Object.keys(notas).length,
                evaluadorEncontrado: evaluador ? evaluador.nombre : null,
                evaluadoEncontrado: evaluado ? evaluado.nombre : null
            });
            if (nuevos.length) console.warn("Campos no reconocidos en", ev.id, nuevos);
            if (!Object.keys(notas).length) console.warn("Sin notas 1..5 en respuestas:", ev.id);
            if (!evaluador) console.warn("No se pudo cruzar el evaluador:", ev.id, ev.evaluador, ev.evaluadorUsuario, ev.evaluadorUid);
            if (!evaluado) console.warn("No se pudo cruzar el auxiliar evaluado:", ev.id, ev.evaluado, ev.evaluadoRegistro, ev.evaluadoUid);
        });
        console.log("Resumen:", resumen);
        console.groupEnd();
        return resumen;
    }

    // Devuelve el auxiliar cuyos identificadores coinciden con el lado
    // indicado del documento (evaluador o evaluado). Se prueban, en orden,
    // uid, usuario/registro, correo, nombre completo y primer nombre.
    function excelResolverAuxiliar(ev, lado, auxiliares) {
        if (!ev) return null;
        const raiz = lado === "evaluado" ? "evaluado" : "evaluador";
        const candidatos = [
            ev[raiz + "Uid"],
            ev[raiz + "Usuario"],
            ev[raiz + "Registro"],
            ev[raiz + "Correo"],
            ev[raiz + "Email"],
            ev[raiz + "Nombre"],
            ev[raiz],
            ev[raiz + "NombrePila"],
            ev[raiz + "nombre"]
        ].filter(function(v) { return v != null && String(v).trim() !== ""; }).map(excelClaveTexto);
        if (!candidatos.length) return null;
        const coincidencias = (auxiliares || []).filter(function(aux) {
            return candidatos.some(function(c) { return aux._claves.indexOf(c) >= 0; });
        });
        return coincidencias.length === 1 ? coincidencias[0] : (coincidencias[0] || null);
    }

    function excelAuxiliaresDesdeUsuarios(usuarios) {
        return (usuarios || [])
            .filter(function(u) {
                return u && u.activo === true && u.eliminado !== true && !u.reemplazadoPor
                    && !esAdminPerfil(u) && !!u.nombre;
            })
            .map(function(u) {
                const aux = {
                    uid: u.uid,
                    nombre: u.nombre,
                    registro: u.registro || '',
                    usuario: u.usuario || '',
                    emailInterno: u.emailInterno || u.correo || '',
                    nombrePila: u.nombrePila || '',
                    rol: u.rol || '',
                    clave: normalizarRegistro(u.registro) || normalizarUsuario(u.nombre)
                };
                // Formas alternas en que Firestore puede identificar al mismo
                // auxiliar dentro de una evaluación.
                aux._claves = [
                    aux.uid, aux.usuario, aux.registro, aux.emailInterno,
                    aux.nombre, aux.nombrePila,
                    primerNombreEvaluador(aux.nombre)
                ].filter(Boolean).map(excelClaveTexto);
                return aux;
            });
    }

    function excelFechaEvaluacion(evaluacion) {
        const creado = evaluacion && evaluacion.creadoEn;
        if (creado) {
            const valor = excelValorFecha(creado);
            if (valor) return valor;
        }
        return excelValorFecha((evaluacion && evaluacion.fecha) || "");
    }

    // Siempre se generan 12 grupos (uno por auxiliar), tengan o no evaluaciones
    // guardadas. El nombre de la pestaña es el mismo primer nombre usado en las
    // columnas, por lo que cada hoja queda rotulada de forma idéntica.
    function excelGruposEvaluadores(auxiliares, evaluaciones) {
        const grupos = auxiliares.map(function(aux) {
            return {
                clave: aux.uid,
                nombre: aux.nombre,
                hoja: aux.hoja,
                evaluaciones: [],
                notas: {}
            };
        });
        const porAuxiliar = {};
        auxiliares.forEach(function(aux, i) { porAuxiliar[aux.uid || aux.clave] = grupos[i]; });
        (evaluaciones || []).forEach(function(ev) {
            const aux = excelResolverAuxiliar(ev, "evaluador", auxiliares);
            if (!aux) return;
            const grupo = porAuxiliar[aux.uid || aux.clave];
            if (grupo) grupo.evaluaciones.push(ev);
        });
        grupos.forEach(function(grupo) {
            grupo.evaluaciones.sort(function(a, b) {
                return excelFechaEvaluacion(a) - excelFechaEvaluacion(b);
            });
        });
        return grupos;
    }

    function excelAuxiliarDeEvaluacion(ev, auxiliares) {
        return excelResolverAuxiliar(ev, "evaluado", auxiliares);
    }

    function construirHojaEvaluador(grupo, auxiliares, catalogo) {
        const ws = {};
        const ultimaCol = 1 + auxiliares.length;
        let r = 0;
        let numeroPregunta = 0;

        ws["!rows"] = [];
        excelCelda(ws, r, 0, "N°", EXCEL_ESTILOS.encabezado);
        excelCelda(ws, r, 1, "PREGUNTA", EXCEL_ESTILOS.encabezado);
        auxiliares.forEach(function(aux, i) {
            excelCelda(ws, r, 2 + i, aux.hoja, EXCEL_ESTILOS.encabezadoAux);
        });
        ws["!rows"][r] = { hpt: 42 };
        r += 1;

        catalogo.forEach(function(area, ai) {
            excelCelda(ws, r, 0, (ai + 1) + ". " + excelTituloArea(area.titulo), EXCEL_ESTILOS.seccionRoja);
            excelCombinar(ws, r, 0, r, ultimaCol, EXCEL_ESTILOS.seccionRoja);
            ws["!rows"][r] = { hpt: 22 };
            r += 1;

            area.items.forEach(function(item) {
                numeroPregunta += 1;
                excelCelda(ws, r, 0, numeroPregunta, EXCEL_ESTILOS.dato);
                excelCelda(ws, r, 1, excelTextoPregunta(item.texto), EXCEL_ESTILOS.texto);
                auxiliares.forEach(function(aux, i) {
                    const notas = grupo.notas[aux.clave] || {};
                    const valor = notas[item.id];
                    const valido = typeof valor === "number" && valor >= 1 && valor <= 5;
                    excelCelda(
                        ws,
                        r,
                        2 + i,
                        valido ? valor : "",
                        valido ? EXCEL_ESTILOS.numero : EXCEL_ESTILOS.dato,
                        { formato: "0" }
                    );
                });
                ws["!rows"][r] = { hpt: 30 };
                r += 1;
            });
        });

        // Columnas de notas anchas solo lo justo para un dígito (1 a 5).
        ws["!cols"] = [{ wch: 5 }, { wch: 58 }].concat(auxiliares.map(function() { return { wch: 6 }; }));
        ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: r - 1, c: ultimaCol } });
        return ws;
    }

    // Fórmula de cada nota: promedia la misma celda de las 12 pestañas de
    // evaluadores. La columna se toma de $E$2, que resuelve la coincidencia
    // parcial del texto libre escrito en B2 contra los nombres de F2:Q2.
    // N() convierte a 0 las celdas vacías; el denominador cuenta solo las
    // notas reales (1 a 5), por lo que no se promedian ausencias.
    function excelFormulaNotaResultados(filaEvaluador, hojas) {
        const refs = hojas.map(function(hoja) {
            return 'N(INDIRECT("\'' + hoja + '\'!"&$E$2&"' + filaEvaluador + '"))';
        });
        const numerador = refs.join('+');
        const denominador = refs.map(function(ref) { return '(' + ref + '>0)'; }).join('+');
        return '=IFERROR((' + numerador + ')/(' + denominador + '),"")';
    }

    function construirHojaResultados(auxiliares, catalogo, grupos, evaluaciones) {
        const ws = {};
        // "hojas" = primer nombre (pestañas y columnas). "oficiales" = nombre
        // completo de Firestore, usado por el buscador libre de B2.
        const hojas = auxiliares.map(function(aux) { return aux.hoja; });
        const oficiales = auxiliares.map(function(aux) { return aux.nombre; });

        // Notas ya calculadas en JS. Se escriben como valor en caché de las
        // fórmulas para que el archivo muestre datos incluso en visores que no
        // recalculan (Excel sí recalcula al abrir por fullCalcOnLoad).
        const acumulados = {};
        (grupos || []).forEach(function(grupo) {
            Object.keys(grupo.notas || {}).forEach(function(clave) {
                acumulados[clave] = acumulados[clave] || {};
                const notas = grupo.notas[clave] || {};
                Object.keys(notas).forEach(function(id) {
                    const valor = notas[id];
                    if (typeof valor === "number" && valor >= 1 && valor <= 5) {
                        acumulados[clave][id] = acumulados[clave][id] || { suma: 0, cantidad: 0 };
                        acumulados[clave][id].suma += valor;
                        acumulados[clave][id].cantidad += 1;
                    }
                });
            });
        });
        function notaCacheada(aux, id) {
            const dato = acumulados[aux.clave] && acumulados[aux.clave][id];
            return dato && dato.cantidad ? dato.suma / dato.cantidad : null;
        }
        const auxConNotas = auxiliares.find(function(aux) {
            return Object.keys(acumulados[aux.clave] || {}).length > 0;
        }) || auxiliares[0];

        let r = 0;
        let numeroPregunta = 0;
        const filasPromedioArea = [];
        const promediosAreaCache = [];

        ws["!rows"] = [];

        // Fila 1: título principal.
        excelCelda(ws, r, 0, "EVALUACIONES", EXCEL_ESTILOS.titulo);
        excelCombinar(ws, r, 0, r, 3, EXCEL_ESTILOS.titulo);
        ws["!rows"][r] = { hpt: 30 };
        r += 1;

        // Fila 2: etiqueta ancha en A2 (una sola línea) + buscador libre en B2.
        // No hay validación de datos: el usuario puede escribir cualquier
        // fragmento ("andy", "fuentes", "wilber", "nagely").
        // Por defecto se selecciona un auxiliar con evaluaciones reales para
        // que la hoja no aparezca vacía al abrir el archivo.
        excelCelda(ws, r, 0, "AUXILIAR EVALUADO:", EXCEL_ESTILOS.filtroEtiqueta);
        excelCelda(ws, r, 1, auxConNotas ? auxConNotas.nombre : oficiales[0], EXCEL_ESTILOS.selector);
        // E2 resuelve la letra de columna (C..N) del auxiliar cuyo nombre
        // oficial CONTIENE lo escrito en B2. Los comodines hacen la búsqueda
        // parcial; MATCH ya ignora mayúsculas/minúsculas. Si no hay coincide-
        // cias se usa "Z" (columna vacía) para que las notas salgan en blanco.
        const columnaCacheada = auxConNotas
            ? XLSX.utils.encode_col(2 + auxiliares.indexOf(auxConNotas))
            : "Z";
        excelCelda(ws, r, 4, columnaCacheada, null, {
            formula: 'IFERROR(CHAR(66+MATCH("*"&$B$2&"*",$F$2:$Q$2,0)),"Z")',
            tipo: 's'
        });
        // F2:Q2: nombres oficiales que alimentan el buscador parcial.
        oficiales.forEach(function(nombre, i) {
            excelCelda(ws, r, 5 + i, nombre);
        });
        r += 1;

        // Fila 3: encabezados de la tabla.
        excelCelda(ws, r, 0, "N°", EXCEL_ESTILOS.encabezado);
        excelCelda(ws, r, 1, "PREGUNTA", EXCEL_ESTILOS.encabezado);
        excelCelda(ws, r, 2, "NOTA", EXCEL_ESTILOS.encabezado);
        excelCelda(ws, r, 3, "PROM.", EXCEL_ESTILOS.encabezado);
        ws["!rows"][r] = { hpt: 24 };
        r += 1;

        // En las pestañas de evaluadores cada área ocupa una fila de título
        // más una fila por pregunta; la primera nota está en la fila 3.
        let filaEvaluador = 3;
        catalogo.forEach(function(area, ai) {
            excelCelda(ws, r, 0, (ai + 1) + ". " + excelTituloArea(area.titulo), EXCEL_ESTILOS.seccionRoja);
            excelCombinar(ws, r, 0, r, 3, EXCEL_ESTILOS.seccionRoja);
            ws["!rows"][r] = { hpt: 22 };
            r += 1;

            const primeraFilaNota = r + 1;
            const notasArea = [];
            area.items.forEach(function(item, idx) {
                numeroPregunta += 1;
                // Fila equivalente en las pestañas de evaluadores.
                const filaNota = filaEvaluador + idx;
                const notaCache = auxConNotas ? notaCacheada(auxConNotas, item.id) : null;
                if (notaCache != null) notasArea.push(notaCache);
                excelCelda(ws, r, 0, numeroPregunta, EXCEL_ESTILOS.dato, { formato: "0" });
                excelCelda(ws, r, 1, excelTextoPregunta(item.texto), EXCEL_ESTILOS.texto);
                excelCelda(ws, r, 2, notaCache, EXCEL_ESTILOS.numero, {
                    formula: excelFormulaNotaResultados(filaNota, hojas),
                    tipo: 'n',
                    formato: "0"
                });
                excelCelda(ws, r, 3, null, EXCEL_ESTILOS.dato);
                ws["!rows"][r] = { hpt: 30 };
                r += 1;
            });
            const ultimaFilaNota = r;
            const promedioAreaCache = notasArea.length
                ? notasArea.reduce(function(a, b) { return a + b; }, 0) / notasArea.length
                : null;
            promediosAreaCache.push(promedioAreaCache);

            // Promedio del área al cierre del bloque de preguntas.
            excelCelda(ws, r, 0, "", EXCEL_ESTILOS.dato);
            excelCelda(ws, r, 1, "PROMEDIO " + excelTituloArea(area.titulo), EXCEL_ESTILOS.etiqueta);
            excelCelda(ws, r, 2, null, EXCEL_ESTILOS.dato);
            excelCelda(ws, r, 3, promedioAreaCache, EXCEL_ESTILOS.promedioArea, {
                formula: '=IFERROR(AVERAGE(C' + primeraFilaNota + ':C' + ultimaFilaNota + '),"")',
                tipo: 'n',
                formato: "0.00"
            });
            ws["!rows"][r] = { hpt: 24 };
            filasPromedioArea.push(r + 1);
            r += 1;
            filaEvaluador += 1 + area.items.length;
        });

        // Fila final TOTAL: promedio de los promedios de área.
        const totalesCache = promediosAreaCache.filter(function(v) { return v != null; });
        const totalCache = totalesCache.length
            ? totalesCache.reduce(function(a, b) { return a + b; }, 0) / totalesCache.length
            : null;
        excelCelda(ws, r, 0, "", EXCEL_ESTILOS.total);
        excelCelda(ws, r, 1, "TOTAL", EXCEL_ESTILOS.total);
        excelCelda(ws, r, 2, null, EXCEL_ESTILOS.total);
        excelCelda(ws, r, 3, totalCache, EXCEL_ESTILOS.total, {
            formula: '=IFERROR(AVERAGE(' + filasPromedioArea.map(function(f) { return 'D' + f; }).join(',') + '),"")',
            tipo: 'n',
            formato: "0.00"
        });
        ws["!rows"][r] = { hpt: 26 };
        r += 1;

        // Detalle estático: todas las evaluaciones leídas desde Firestore.
        // Así se puede comprobar de un vistazo que ninguna quedó fuera,
        // aunque el visor de Excel no recalcule las fórmulas de arriba.
        if (evaluaciones && evaluaciones.length) {
            r += 2;
            excelCelda(ws, r, 0, "DETALLE DE EVALUACIONES CARGADAS DESDE FIRESTORE", EXCEL_ESTILOS.titulo);
            excelCombinar(ws, r, 0, r, 3, EXCEL_ESTILOS.titulo);
            ws["!rows"][r] = { hpt: 26 };
            r += 1;
            excelCelda(ws, r, 0, "EVALUADOR", EXCEL_ESTILOS.encabezado);
            excelCelda(ws, r, 1, "EVALUADO", EXCEL_ESTILOS.encabezado);
            excelCelda(ws, r, 2, "PROM.", EXCEL_ESTILOS.encabezado);
            excelCelda(ws, r, 3, "PERÍODO", EXCEL_ESTILOS.encabezado);
            ws["!rows"][r] = { hpt: 24 };
            r += 1;
            evaluaciones.slice().sort(function(a, b) {
                return excelFechaEvaluacion(b) - excelFechaEvaluacion(a);
            }).forEach(function(ev) {
                const evaluador = excelResolverAuxiliar(ev, "evaluador", auxiliares);
                const evaluado = excelResolverAuxiliar(ev, "evaluado", auxiliares);
                excelCelda(ws, r, 0, evaluador ? evaluador.nombre : (ev.evaluador || ev.evaluadorUsuario || ""), EXCEL_ESTILOS.texto);
                excelCelda(ws, r, 1, evaluado ? evaluado.nombre : (ev.evaluado || ev.evaluadoRegistro || ""), EXCEL_ESTILOS.texto);
                excelCelda(ws, r, 2, Number(ev.promedio) || 0, EXCEL_ESTILOS.numero, { formato: "0.00" });
                excelCelda(ws, r, 3, periodoDeEvaluacion(ev), EXCEL_ESTILOS.dato);
                ws["!rows"][r] = { hpt: 24 };
                r += 1;
            });
        }

        // A ancha para la etiqueta en una línea; B para nombres completos;
        // C/D numéricas angostas. E:Q ocultas (ayuda del buscador).
        ws["!cols"] = [{ wch: 22 }, { wch: 56 }, { wch: 6 }, { wch: 8 }]
            .concat([{ hidden: true }])
            .concat(oficiales.map(function() { return { hidden: true }; }));
        ws["!ref"] = XLSX.utils.encode_range({
            s: { r: 0, c: 0 },
            e: { r: r - 1, c: 5 + oficiales.length - 1 }
        });
        return ws;
    }

    async function exportarExcel() {
        if (typeof XLSX === "undefined") {
            showAppModal("No se pudo cargar la librería de Excel. Verifique su conexión a internet e intente de nuevo.");
            return;
        }
        try {
            if (!fbDb) throw new Error("Firestore no está disponible.");

            // Sin where/orderBy/limit: anyadir un orderBy por un campo opcional
            // (por ejemplo creadoEn) haría que Firestore omitiera los documentos
            // que no tienen ese campo. .get() sin filtros trae TODAS las
            // evaluaciones de la colección, sin importar el rol de la sesión.
            console.info("[ScoreLab Excel] Leyendo todas las evaluaciones desde Firestore…");
            const respuesta = await Promise.all([
                fbDb.collection("evaluaciones").get(),
                fbDb.collection("usuarios").get(),
                fbDb.collection("configuracion").doc("cuestionario").get()
            ]);
            const evaluaciones = respuesta[0].docs.map(function(doc) {
                return Object.assign({ id: doc.id }, doc.data() || {});
            });
            const usuarios = respuesta[1].docs.map(mapearUsuarioDoc);

            const auxiliares = excelAuxiliaresDesdeUsuarios(usuarios);
            if (auxiliares.length === 0) {
                showAppModal("No hay auxiliares activos para exportar.");
                return;
            }
            const usadosColumnas = new Set();
            auxiliares.forEach(function(aux) {
                aux.hoja = excelNombreHoja(aux.nombre, usadosColumnas);
            });
            // Mismo orden A-Z para las pestañas y para las columnas de evaluados.
            auxiliares.sort(function(a, b) {
                return a.hoja.localeCompare(b.hoja, 'es', { sensitivity: 'base' });
            });

            // El Excel se construye siempre con el catálogo persistido, aunque
            // el canal de escucha todavía no haya entregado el primer snapshot.
            const snapCatalogo = respuesta[2];
            if (snapCatalogo.exists) {
                const norm = normalizarAreasCatalogo((snapCatalogo.data() || {}).areas);
                if (norm) catalogoCache = norm;
                catalogoDocExiste = true;
            }
            const catalogo = excelCatalogo();
            const auditoria = excelAuditarEvaluaciones(evaluaciones, auxiliares);
            const grupos = excelGruposEvaluadores(auxiliares, evaluaciones);

            let evaluacionesUbicadas = 0;
            let notasEscritas = 0;
            grupos.forEach(function(grupo) {
                auxiliares.forEach(function(aux) { grupo.notas[aux.clave] = {}; });
                grupo.evaluaciones.forEach(function(ev) {
                    const aux = excelAuxiliarDeEvaluacion(ev, auxiliares);
                    if (!aux) return;
                    evaluacionesUbicadas += 1;
                    const notas = excelNotasValidas(ev.respuestas);
                    Object.keys(notas).forEach(function(id) {
                        // Si el mismo evaluador evaluó al mismo auxiliar en otro
                        // período, prevalece la evaluación más reciente (los
                        // grupos ya están ordenados por fecha) y se avisa.
                        if (grupo.notas[aux.clave][id] !== undefined) {
                            console.warn("[ScoreLab Excel] Nota duplicada; se conserva la más reciente:",
                                grupo.nombre, "→", aux.nombre, id, ev.id);
                        }
                        grupo.notas[aux.clave][id] = notas[id];
                        notasEscritas += 1;
                    });
                });
            });
            console.info("[ScoreLab Excel] Resultado del cruce:", {
                documentosLeidos: auditoria.total,
                evaluacionesUbicadas: evaluacionesUbicadas,
                evaluacionesSinUbicar: auditoria.total - evaluacionesUbicadas,
                notasEscritas: notasEscritas,
                hojas: grupos.length
            });

            const wb = XLSX.utils.book_new();
            wb.Props = {
                Title: "ScoreLab - Evaluaciones por Evaluador",
                Subject: "Calificaciones de 1 a 5 por auxiliar evaluado",
                Author: "ScoreLab",
                CreatedDate: new Date()
            };
            wb.Workbook = { CalcPr: { fullCalcOnLoad: true } };
            grupos.forEach(function(grupo) {
                XLSX.utils.book_append_sheet(
                    wb,
                    construirHojaEvaluador(grupo, auxiliares, catalogo),
                    grupo.hoja
                );
            });
            XLSX.utils.book_append_sheet(
                wb,
                construirHojaResultados(auxiliares, catalogo, grupos, evaluaciones),
                "Resultados"
            );

            const hoy = new Date();
            const fecha = hoy.getFullYear() + "-" + String(hoy.getMonth() + 1).padStart(2, "0") + "-" + String(hoy.getDate()).padStart(2, "0");
            const nombreArchivo = "ScoreLab_Evaluaciones_Por_Evaluador_" + fecha + ".xlsx";
            XLSX.writeFile(wb, nombreArchivo);
            showAppModal("Archivo Excel generado correctamente.\n\n" +
                "Evaluaciones cargadas desde Firestore: " + evaluaciones.length + "\n" +
                "Evaluaciones ubicadas en su hoja: " + evaluacionesUbicadas + "\n" +
                "Notas (1 a 5) exportadas: " + notasEscritas + "\n\n" +
                "Incluye las " + grupos.length +
                " hojas de evaluadores (A-Z) y la pestaña Resultados con filtro, fórmulas y el detalle de evaluaciones.");
        } catch (error) {
            console.error("Exportar Excel:", error);
            showAppModal("No se pudo generar el archivo Excel.\n\n" + (error && error.message ? error.message : "Intente de nuevo."));
        }
    }

    // ============================================================
    // Gestión del catálogo de preguntas (configuracion/cuestionario)
    // ============================================================
    function mostrarErrorConfig(mensaje) {
        if (!configCatalogoError) return;
        configCatalogoError.textContent = mensaje || '';
        configCatalogoError.classList.toggle('hidden', !mensaje);
    }

    function mostrarErrorCatalogoModal(mensaje) {
        if (!catalogoFormError) return;
        catalogoFormError.textContent = mensaje || '';
        catalogoFormError.classList.toggle('hidden', !mensaje);
    }

    async function guardarGestionFirestore(valor) {
        if (!fbDb) {
            showAppModal('Firestore no está disponible en este momento.');
            return false;
        }
        try {
            await fbDb.collection('configuracion').doc('gestion').set({
                gestion: valor,
                actualizadoEn: firebase.firestore.FieldValue.serverTimestamp(),
                actualizadoPor: currentUser ? (currentUser.uid || '') : ''
            }, { merge: true });
            // La escritura ya se completó; el refresco posterior es best-effort.
            gestionCache = valor;
            gestionDocExiste = true;
            actualizarVistaGestion();
            try {
                const snap = await fbDb.collection('configuracion').doc('gestion').get();
                aplicarSnapshotGestion(snap);
            } catch (e) {
                console.warn('No se pudo refrescar la gestión tras guardar:', e);
            }
            return true;
        } catch (error) {
            console.error('Guardar gestión:', error);
            showAppModal('No se pudo guardar la gestión en Firestore.\n\n' +
                (error && error.message ? error.message : 'Intente de nuevo.'));
            return false;
        }
    }

    async function migrarGestionFirestore() {
        if (!fbDb || !currentUser || !esAdminPerfil(currentUser)) return;
        try {
            const ref = fbDb.collection('configuracion').doc('gestion');
            const snap = await ref.get();
            if (!snap.exists) return;
            const guardado = String((snap.data() || {}).gestion || '');
            const normalizado = normalizarGestion(guardado);
            if (!normalizado || normalizado === guardado) return;
            await ref.set({
                gestion: normalizado,
                actualizadoEn: firebase.firestore.FieldValue.serverTimestamp(),
                actualizadoPor: currentUser.uid || ''
            }, { merge: true });
            gestionCache = normalizado;
            gestionDocExiste = true;
            actualizarVistaGestion();
        } catch (error) {
            console.warn('No se pudo migrar la gestión a formato de 4 dígitos:', error);
        }
    }

    async function sembrarCatalogoFirestore() {
        if (!fbDb) return;
        try {
            await fbDb.collection('configuracion').doc('cuestionario').set({
                areas: catalogoAreas(),
                creadoEn: firebase.firestore.FieldValue.serverTimestamp(),
                actualizadoEn: firebase.firestore.FieldValue.serverTimestamp(),
                actualizadoPor: currentUser ? (currentUser.uid || '') : ''
            }, { merge: true });
            const snap = await fbDb.collection('configuracion').doc('cuestionario').get();
            aplicarSnapshotCatalogo(snap);
        } catch (error) {
            console.warn('No se pudo inicializar el catálogo en Firestore:', error);
        }
    }

    async function guardarAreasFirestore(areas, mensaje) {
        if (!fbDb) {
            showAppModal('Firestore no está disponible en este momento.');
            return false;
        }
        try {
            await fbDb.collection('configuracion').doc('cuestionario').set({
                areas: areas,
                actualizadoEn: firebase.firestore.FieldValue.serverTimestamp(),
                actualizadoPor: currentUser ? (currentUser.uid || '') : ''
            }, { merge: true });
            // Refresco inmediato desde Firestore: la vista del Jefe refleja lo
            // persistido aunque el canal de escucha esté temporalmente caído.
            // Es best-effort: la escritura ya se completó, así que un fallo aquí
            // no debe mostrarse como error de guardado.
            try {
                const snap = await fbDb.collection('configuracion').doc('cuestionario').get();
                aplicarSnapshotCatalogo(snap);
            } catch (e) {
                console.warn('No se pudo refrescar el catálogo tras guardar:', e);
            }
            if (mensaje) showAppModal(mensaje);
            return true;
        } catch (error) {
            console.error('Guardar catálogo de preguntas:', error);
            showAppModal('No se pudo guardar el catálogo en Firestore.\n\n' + (error && error.message ? error.message : 'Intente de nuevo.'));
            return false;
        }
    }

    function renderConfiguracionCatalogo() {
        if (!configAreasContainer) return;
        const areas = catalogoAreas();
        const boton = function(accion, etiqueta, areaKey, id, peligro) {
            const estilo = peligro
                ? 'background: rgba(220,38,38,0.10); border-color: rgba(220,38,38,0.55); color: #dc2626;'
                : 'background: var(--bg-secondary); border-color: var(--border-color); color: var(--text-primary);';
            return `<button type="button" data-accion="${accion}" data-area="${escaparHtml(areaKey)}" data-id="${escaparHtml(id || '')}" class="px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors duration-200 whitespace-nowrap" style="${estilo}">${etiqueta}</button>`;
        };
        configAreasContainer.innerHTML = areas.map(function(area, ai) {
            const preguntas = area.preguntas.map(function(pregunta, pi) {
                return `<div class="flex flex-col sm:flex-row sm:items-start gap-3 py-3 border-b" style="border-color: var(--border-color);">
                    <span class="text-xs text-muted font-semibold w-6 flex-shrink-0 pt-1">${pi + 1}.</span>
                    <p class="flex-1 min-w-0 text-sm text-primary break-words">${escaparHtml(pregunta.texto)}</p>
                    <div class="flex gap-2 flex-shrink-0 flex-wrap">
                        ${boton('editar-pregunta', 'Editar', area.key, pregunta.id)}
                        ${boton('eliminar-pregunta', 'Eliminar', area.key, pregunta.id, true)}
                    </div>
                </div>`;
            }).join('');
            return `<section class="eval-card rounded-xl p-5" style="border-color: var(--border-color);">
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
                    <div class="min-w-0">
                        <h3 class="text-base font-semibold text-red-500 break-words">${ai + 1}. ${escaparHtml(area.titulo)}</h3>
                        <p class="text-xs text-muted mt-0.5">Clave: ${escaparHtml(area.key)} · ${area.preguntas.length} pregunta(s)</p>
                    </div>
                    <div class="flex gap-2 flex-wrap">
                        ${boton('editar-area', 'Editar título', area.key, '')}
                        ${boton('nueva-pregunta', 'Agregar pregunta', area.key, '')}
                        ${boton('eliminar-area', 'Eliminar área', area.key, '', true)}
                    </div>
                </div>
                <div>${preguntas || '<p class="text-sm text-muted py-3">Sin preguntas. Agregue la primera.</p>'}</div>
            </section>`;
        }).join('') || '<p class="text-sm text-muted">No hay áreas configuradas.</p>';
    }

    function abrirModalCatalogo(modo, areaKey, preguntaId) {
        if (!catalogoModal) return;
        const area = catalogoAreas().find(function(a) { return a.key === areaKey; }) || null;
        const pregunta = area ? (area.preguntas.find(function(p) { return p.id === preguntaId; }) || null) : null;
        if (!area) {
            showAppModal('No se encontró el área seleccionada.');
            return;
        }
        if (modo === 'editar-pregunta' && !pregunta) {
            showAppModal('No se encontró la pregunta seleccionada.');
            return;
        }
        catalogoEditando = { modo: modo, areaKey: areaKey, preguntaId: preguntaId };
        mostrarErrorCatalogoModal('');
        let titulo = '';
        let subtitulo = '';
        let etiqueta = '';
        let valor = '';
        if (modo === 'editar-area') {
            titulo = 'Editar título del área';
            subtitulo = area.titulo;
            etiqueta = 'Título del área';
            valor = area.titulo;
        } else if (modo === 'nueva-pregunta') {
            titulo = 'Nueva pregunta';
            subtitulo = 'Área: ' + area.titulo;
            etiqueta = 'Texto de la pregunta';
        } else {
            titulo = 'Editar pregunta';
            subtitulo = 'Área: ' + area.titulo;
            etiqueta = 'Texto de la pregunta';
            valor = pregunta.texto;
        }
        if (catalogoModalTitle) catalogoModalTitle.textContent = titulo;
        if (catalogoModalSubtitle) catalogoModalSubtitle.textContent = subtitulo;
        if (catalogoTextoLabel) catalogoTextoLabel.textContent = etiqueta;
        if (catalogoTexto) catalogoTexto.value = valor;
        if (catalogoGuardar) catalogoGuardar.textContent = 'Guardar cambios';
        catalogoModal.setAttribute('aria-hidden', 'false');
        catalogoModal.classList.add('is-open');
        setTimeout(function() {
            if (catalogoTexto) { try { catalogoTexto.focus(); } catch (e) {} }
        }, 120);
    }

    function cerrarModalCatalogo() {
        if (catalogoModal) {
            catalogoModal.classList.remove('is-open');
            catalogoModal.setAttribute('aria-hidden', 'true');
        }
        catalogoEditando = null;
        mostrarErrorCatalogoModal('');
    }

    if (configAreasContainer) {
        configAreasContainer.addEventListener('click', async function(e) {
            const boton = e.target.closest('button[data-accion]');
            if (!boton) return;
            const accion = boton.getAttribute('data-accion');
            const areaKey = boton.getAttribute('data-area') || '';
            const preguntaId = boton.getAttribute('data-id') || '';
            if (accion === 'editar-area' || accion === 'nueva-pregunta' || accion === 'editar-pregunta') {
                abrirModalCatalogo(accion, areaKey, preguntaId);
                return;
            }
            const area = catalogoAreas().find(function(a) { return a.key === areaKey; });
            if (!area) return;

            if (accion === 'eliminar-area') {
                if (catalogoAreas().length <= 1) {
                    showAppModal('Debe conservar al menos un área en el cuestionario.');
                    return;
                }
                const aceptadoArea = await pedirConfirmacion('Eliminar área',
                    '¿Eliminar el área "' + area.titulo + '" y sus ' + area.preguntas.length +
                    ' pregunta(s)?\n\nLas evaluaciones ya registradas conservan su historial.', 'Eliminar');
                if (!aceptadoArea) return;
                const areasRestantes = catalogoAreas().filter(function(a) { return a.key !== areaKey; });
                await guardarAreasFirestore(areasRestantes, 'Área eliminada correctamente.');
                return;
            }

            if (accion !== 'eliminar-pregunta') return;
            const pregunta = area.preguntas.find(function(p) { return p.id === preguntaId; }) || null;
            if (!pregunta) return;
            const aceptado = await pedirConfirmacion('Eliminar pregunta',
                '¿Eliminar la pregunta "' + pregunta.texto + '"?\n\nLas evaluaciones ya registradas conservan su historial.', 'Eliminar');
            if (!aceptado) return;
            const areas = catalogoAreas().map(function(a) {
                if (a.key !== areaKey) return a;
                return Object.assign({}, a, {
                    preguntas: a.preguntas.filter(function(p) { return p.id !== preguntaId; })
                });
            });
            await guardarAreasFirestore(areas, 'Pregunta eliminada correctamente.');
        });
    }

    if (configGestionForm) {
        configGestionForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            mostrarErrorGestion('');
            if (!currentUser || !esAdminPerfil(currentUser)) {
                showAppModal('Solo el administrador puede modificar la gestión.');
                return;
            }
            const valor = normalizarGestion(configGestionInput ? configGestionInput.value : '');
            if (!valor) {
                mostrarErrorGestion('Use un año de 4 dígitos (por ejemplo, 2026).');
                return;
            }
            const boton = configGestionForm.querySelector('button[type="submit"]');
            if (boton) boton.disabled = true;
            try {
                const ok = await guardarGestionFirestore(valor);
                if (ok) {
                    showAppModal('Gestión actualizada a ' + valor + '.\n\nEl cambio se reflejará automáticamente en las cuentas de los evaluadores.');
                }
            } finally {
                if (boton) boton.disabled = false;
            }
        });
    }

    if (configNuevaAreaForm) {
        configNuevaAreaForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            mostrarErrorConfig('');
            const titulo = (configNuevaAreaTitulo ? configNuevaAreaTitulo.value : '').trim();
            if (!titulo) {
                mostrarErrorConfig('Ingrese el título de la nueva área.');
                return;
            }
            let max = 0;
            catalogoAreas().forEach(function(a) {
                const m = /^p(\d+)$/.exec(a.key);
                if (m) max = Math.max(max, parseInt(m[1], 10));
            });
            const key = 'p' + (max + 1);
            const areas = catalogoAreas().concat([{ key: key, titulo: titulo, preguntas: [] }]);
            const ok = await guardarAreasFirestore(areas, 'Área agregada correctamente.');
            if (ok && configNuevaAreaTitulo) configNuevaAreaTitulo.value = '';
        });
    }

    if (catalogoForm) {
        catalogoForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            if (!catalogoEditando) return;
            const texto = (catalogoTexto ? catalogoTexto.value : '').trim();
            if (!texto) {
                mostrarErrorCatalogoModal('El texto no puede estar vacío.');
                return;
            }
            const modo = catalogoEditando.modo;
            const areaKey = catalogoEditando.areaKey;
            const preguntaId = catalogoEditando.preguntaId;
            let areas = catalogoAreas();
            let mensaje = 'Cambios guardados correctamente.';
            if (modo === 'editar-area') {
                areas = areas.map(function(a) {
                    return a.key === areaKey ? Object.assign({}, a, { titulo: texto }) : a;
                });
                mensaje = 'Título del área actualizado correctamente.';
            } else if (modo === 'nueva-pregunta') {
                areas = areas.map(function(a) {
                    if (a.key !== areaKey) return a;
                    let max = 0;
                    a.preguntas.forEach(function(p) {
                        const m = /_(\d+)$/.exec(p.id);
                        if (m) max = Math.max(max, parseInt(m[1], 10));
                    });
                    const id = areaKey + '_' + (max + 1);
                    return Object.assign({}, a, {
                        preguntas: a.preguntas.concat([{ id: id, texto: texto }])
                    });
                });
                mensaje = 'Pregunta agregada correctamente.';
            } else {
                areas = areas.map(function(a) {
                    if (a.key !== areaKey) return a;
                    return Object.assign({}, a, {
                        preguntas: a.preguntas.map(function(p) {
                            return p.id === preguntaId ? Object.assign({}, p, { texto: texto }) : p;
                        })
                    });
                });
                mensaje = 'Pregunta actualizada correctamente.';
            }
            const ok = await guardarAreasFirestore(areas, mensaje);
            if (ok) cerrarModalCatalogo();
        });
    }

    if (catalogoCancelar) catalogoCancelar.addEventListener('click', cerrarModalCatalogo);
    if (catalogoModal) catalogoModal.addEventListener('click', function(e) {
        if (e.target === catalogoModal) cerrarModalCatalogo();
    });
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && catalogoModal && catalogoModal.classList.contains('is-open')) cerrarModalCatalogo();
    });

    // ============================================================
    // Gestión de usuarios: registro, edición, restablecimiento,
    // desactivación/reactivación y eliminación lógica.
    // ============================================================
    function usuarioPorUid(uid) {
        return usuariosCache.find(function(u) { return u.uid === uid; }) || null;
    }

    function limpiarErrorUsuario() {
        if (!usuarioFormError) return;
        usuarioFormError.textContent = '';
        usuarioFormError.classList.add('hidden');
    }

    function mostrarErrorUsuario(mensaje) {
        if (!usuarioFormError) {
            showAppModal(mensaje);
            return;
        }
        usuarioFormError.textContent = mensaje;
        usuarioFormError.classList.remove('hidden');
    }

    function limpiarErrorReset() {
        if (!resetPasswordError) return;
        resetPasswordError.textContent = '';
        resetPasswordError.classList.add('hidden');
    }

    function mostrarErrorReset(mensaje) {
        if (!resetPasswordError) {
            showAppModal(mensaje);
            return;
        }
        resetPasswordError.textContent = mensaje;
        resetPasswordError.classList.remove('hidden');
    }

    function mensajeErrorGestion(error) {
        const code = String((error && error.code) || '');
        if (code.indexOf('email-already-in-use') >= 0) return 'Ya existe una cuenta de acceso con ese usuario.';
        if (code.indexOf('weak-password') >= 0) return 'La contraseña es demasiado débil. Use al menos 6 caracteres.';
        if (code.indexOf('invalid-email') >= 0) return 'El nombre de usuario contiene caracteres no permitidos.';
        if (code.indexOf('network-request-failed') >= 0) return 'No hay conexión con Firebase. Verifique su internet.';
        if (code.indexOf('permission-denied') >= 0) return 'No tiene permisos para realizar esta operación.';
        return (error && error.message) ? error.message : 'No se pudo completar la operación.';
    }

    function validarUsuarioTexto(usuario) {
        return /^[A-Za-z0-9._-]{3,32}$/.test(usuario);
    }

    function validarRegistroTexto(registro) {
        return /^[A-Za-z0-9-]{1,24}$/.test(registro);
    }

    function registroEnUso(registro, exceptUid) {
        const id = registroDocId(registro);
        return usuariosCache.some(function(u) {
            return u.uid !== exceptUid && registroDocId(u.registro) === id;
        });
    }

    function usuarioEnUso(usuario, exceptUid) {
        const id = usuarioDocId(usuario);
        return usuariosCache.some(function(u) {
            return u.uid !== exceptUid && usuarioDocId(u.usuario) === id;
        });
    }

    async function verificarUnicidad(registro, usuario, exceptUid) {
        if (registroEnUso(registro, exceptUid)) {
            throw new Error('El registro universitario ya está asignado a otro usuario.');
        }
        if (usuarioEnUso(usuario, exceptUid)) {
            throw new Error('El nombre de usuario ya está en uso. Elija otro.');
        }
        if (!fbDb) return;
        const comprobaciones = [
            fbDb.collection('registros').doc(registroDocId(registro)).get(),
            fbDb.collection('login').doc(usuarioDocId(usuario)).get()
        ];
        const resultados = await Promise.all(comprobaciones);
        const regSnap = resultados[0];
        const loginSnap = resultados[1];
        if (regSnap.exists && regSnap.data() && regSnap.data().uid !== exceptUid) {
            throw new Error('El registro universitario ya está asignado a otro usuario.');
        }
        if (loginSnap.exists && loginSnap.data() && loginSnap.data().uid !== exceptUid) {
            throw new Error('El nombre de usuario ya está en uso. Elija otro.');
        }
    }

    function cerrarModalUsuario() {
        if (usuarioModal) {
            usuarioModal.classList.remove('is-open');
            usuarioModal.setAttribute('aria-hidden', 'true');
        }
        usuarioEditandoUid = null;
        if (usuarioForm) usuarioForm.reset();
        limpiarErrorUsuario();
        if (passwordGeneradaAviso) {
            passwordGeneradaAviso.textContent = '';
            passwordGeneradaAviso.classList.add('hidden');
        }
        restablecerCampoPassword(nuevoPasswordInput, toggleNuevoPassword);
        restablecerCampoPassword(nuevoPasswordConfirmInput, toggleNuevoPasswordConfirm);
        if (usuarioFormGuardar) usuarioFormGuardar.disabled = false;
    }

    // Mantiene el selector de carrera con las opciones habituales y, si el
    // usuario ya tiene una carrera personalizada guardada, la preserva.
    function seleccionarCarrera(valor) {
        if (!nuevaCarreraSelect) return;
        Array.prototype.slice.call(nuevaCarreraSelect.options).forEach(function(op) {
            if (CARRERAS_PERMITIDAS.indexOf(op.value) < 0) nuevaCarreraSelect.removeChild(op);
        });
        const carrera = String(valor || '').trim() || CARRERA_SISTEMAS;
        if (CARRERAS_PERMITIDAS.indexOf(carrera) < 0) {
            const op = document.createElement('option');
            op.value = carrera;
            op.textContent = carrera;
            nuevaCarreraSelect.appendChild(op);
        }
        nuevaCarreraSelect.value = carrera;
    }

    function abrirModalUsuario(uid) {
        if (!usuarioModal) return;
        const editando = uid ? usuarioPorUid(uid) : null;
        if (uid && !editando) {
            showAppModal('No se encontró el usuario seleccionado.');
            return;
        }
        usuarioEditandoUid = editando ? editando.uid : null;
        limpiarErrorUsuario();
        if (passwordGeneradaAviso) {
            passwordGeneradaAviso.textContent = '';
            passwordGeneradaAviso.classList.add('hidden');
        }

        if (editando) {
            if (usuarioModalTitle) usuarioModalTitle.textContent = 'Editar usuario';
            if (usuarioModalSubtitle) usuarioModalSubtitle.textContent = 'Actualice el nombre, el apellido, el registro, la carrera o el rol. Las credenciales no cambian en esta pantalla.';
            if (usuarioFormGuardar) usuarioFormGuardar.textContent = 'Guardar cambios';
            if (credencialesSection) credencialesSection.classList.add('hidden');
            const partesNombre = String(editando.nombre || '').trim().split(/\s+/);
            if (nuevoNombreInput) nuevoNombreInput.value = editando.nombrePila || partesNombre.slice(0, Math.max(1, partesNombre.length - 1)).join(' ');
            if (nuevoApellidoInput) nuevoApellidoInput.value = editando.apellido || (partesNombre.length > 1 ? partesNombre[partesNombre.length - 1] : '');
            if (nuevoRegistroInput) nuevoRegistroInput.value = editando.registro || '';
            if (nuevoRolSelect) nuevoRolSelect.value = ROLES_PERMITIDOS.indexOf(editando.rol) >= 0 ? editando.rol : 'Auxiliar';
            seleccionarCarrera(carreraEfectiva(editando));
        } else {
            if (usuarioForm) usuarioForm.reset();
            if (usuarioModalTitle) usuarioModalTitle.textContent = 'Registrar Usuario';
            if (usuarioModalSubtitle) usuarioModalSubtitle.textContent = 'Complete los datos personales y defina las credenciales de acceso.';
            if (usuarioFormGuardar) usuarioFormGuardar.textContent = 'Registrar Usuario';
            if (credencialesSection) credencialesSection.classList.remove('hidden');
            if (nuevoRolSelect) nuevoRolSelect.value = 'Auxiliar';
            seleccionarCarrera(CARRERA_SISTEMAS);
            restablecerCampoPassword(nuevoPasswordInput, toggleNuevoPassword);
            restablecerCampoPassword(nuevoPasswordConfirmInput, toggleNuevoPasswordConfirm);
        }

        usuarioModal.setAttribute('aria-hidden', 'false');
        usuarioModal.classList.add('is-open');
        setTimeout(function() {
            if (nuevoNombreInput) {
                try { nuevoNombreInput.focus(); } catch (e) {}
            }
        }, 120);
    }

    function actualizarIconoPassword(boton, visible) {
        if (!boton) return;
        const ojo = boton.querySelector('[data-icon="eye"]');
        const ojoTachado = boton.querySelector('[data-icon="eye-off"]');
        if (ojo) ojo.classList.toggle('hidden', visible);
        if (ojoTachado) ojoTachado.classList.toggle('hidden', !visible);
        const etiqueta = visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
        boton.setAttribute('aria-label', etiqueta);
        boton.setAttribute('title', etiqueta);
    }

    function alternarPassword(input, boton) {
        if (!input) return;
        const visible = input.type === 'password';
        input.type = visible ? 'text' : 'password';
        actualizarIconoPassword(boton, visible);
    }

    function restablecerCampoPassword(input, boton) {
        if (input) {
            input.value = '';
            input.type = 'password';
        }
        actualizarIconoPassword(boton, false);
    }

    function usarPasswordGenerada() {
        const nueva = generarPasswordTemporal();
        if (nuevoPasswordInput) {
            nuevoPasswordInput.value = nueva;
            nuevoPasswordInput.type = 'text';
            actualizarIconoPassword(toggleNuevoPassword, true);
        }
        if (nuevoPasswordConfirmInput) {
            nuevoPasswordConfirmInput.value = nueva;
            nuevoPasswordConfirmInput.type = 'text';
            actualizarIconoPassword(toggleNuevoPasswordConfirm, true);
        }
        if (passwordGeneradaAviso) {
            passwordGeneradaAviso.textContent = 'Contraseña generada: ' + nueva + '  ·  Compártala con el usuario; deberá cambiarla al iniciar sesión.';
            passwordGeneradaAviso.classList.remove('hidden');
        }
    }

    function prepararPasswordManual() {
        restablecerCampoPassword(nuevoPasswordInput, toggleNuevoPassword);
        restablecerCampoPassword(nuevoPasswordConfirmInput, toggleNuevoPasswordConfirm);
        if (nuevoPasswordInput) {
            try { nuevoPasswordInput.focus(); } catch (e) {}
        }
        if (passwordGeneradaAviso) {
            passwordGeneradaAviso.textContent = '';
            passwordGeneradaAviso.classList.add('hidden');
        }
    }

    async function conCuentaSecundaria(email, password, callback) {
        if (!window.firebase || !firebaseConfig) {
            throw new Error('Firebase no está disponible. Verifique su conexión.');
        }
        const nombreApp = 'scorelab-gestor-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
        const app = firebase.initializeApp(firebaseConfig, nombreApp);
        const authSecundaria = app.auth();
        let credencial = null;
        try {
            credencial = await authSecundaria.createUserWithEmailAndPassword(email, passwordFirebase(password));
        } catch (error) {
            try { await app.delete(); } catch (e) {}
            throw error;
        }
        try {
            return await callback(credencial.user.uid);
        } catch (error) {
            try { await credencial.user.delete(); } catch (e) {}
            throw error;
        } finally {
            try { await authSecundaria.signOut(); } catch (e) {}
            try { await app.delete(); } catch (e) {}
        }
    }

    function cerrarModalResetPassword() {
        if (resetPasswordModal) {
            resetPasswordModal.classList.remove('is-open');
            resetPasswordModal.setAttribute('aria-hidden', 'true');
        }
        usuarioResetUid = null;
        if (resetPasswordForm) resetPasswordForm.reset();
        restablecerCampoPassword(resetPasswordInput, toggleResetPassword);
        limpiarErrorReset();
    }

    function abrirModalResetPassword(uid) {
        if (!resetPasswordModal) return;
        const usuario = usuarioPorUid(uid);
        if (!usuario) {
            showAppModal('No se encontró el usuario seleccionado.');
            return;
        }
        usuarioResetUid = uid;
        limpiarErrorReset();
        restablecerCampoPassword(resetPasswordInput, toggleResetPassword);
        if (resetPasswordUsuario) {
            resetPasswordUsuario.textContent = (usuario.nombre || '') + ' · Usuario: ' + (usuario.usuario || '') + ' · Registro: ' + (usuario.registro || '—');
        }
        resetPasswordModal.setAttribute('aria-hidden', 'false');
        resetPasswordModal.classList.add('is-open');
        setTimeout(function() {
            if (resetPasswordInput) {
                try { resetPasswordInput.focus(); } catch (e) {}
            }
        }, 120);
    }

    function pedirConfirmacion(titulo, mensaje, textoAceptar) {
        return new Promise(function(resolve) {
            if (!confirmModal) {
                resolve(window.confirm(mensaje));
                return;
            }
            if (confirmTitle) confirmTitle.textContent = titulo || 'Confirmar acción';
            if (confirmMessage) confirmMessage.textContent = mensaje || '';
            if (confirmAceptar) confirmAceptar.textContent = textoAceptar || 'Aceptar';
            confirmResolver = resolve;
            confirmModal.setAttribute('aria-hidden', 'false');
            confirmModal.classList.add('is-open');
            setTimeout(function() {
                if (confirmAceptar) {
                    try { confirmAceptar.focus(); } catch (e) {}
                }
            }, 100);
        });
    }

    function resolverConfirmacion(valor) {
        if (confirmModal) {
            confirmModal.classList.remove('is-open');
            confirmModal.setAttribute('aria-hidden', 'true');
        }
        const resolver = confirmResolver;
        confirmResolver = null;
        if (resolver) resolver(valor);
    }

    if (confirmAceptar) confirmAceptar.addEventListener('click', function() { resolverConfirmacion(true); });
    if (confirmCancelar) confirmCancelar.addEventListener('click', function() { resolverConfirmacion(false); });
    if (confirmModal) {
        confirmModal.addEventListener('click', function(e) {
            if (e.target === confirmModal) resolverConfirmacion(false);
        });
    }

    async function manejarAccionUsuario(accion, uid) {
        const usuario = usuarioPorUid(uid);
        if (!usuario) return;
        if (usuario.eliminado === true) {
            showAppModal('El usuario fue eliminado. Su historial se conserva en "Eliminados / historial" y no admite acciones.');
            return;
        }
        if (accion === 'cambiar-password-admin') {
            if (!esAdminPerfil(usuario)) {
                showAppModal('Esta opción solo está disponible para la cuenta administrativa.');
                return;
            }
            const uidActual = fbAuth && fbAuth.currentUser ? fbAuth.currentUser.uid : '';
            if (usuario.uid !== uidActual) {
                showAppModal('La contraseña de otra cuenta administrativa debe cambiarla su titular desde su propio inicio de sesión.');
                return;
            }
            abrirModalCambioPassword();
            return;
        }
        if (accion === 'editar') {
            abrirModalUsuario(uid);
            return;
        }
        if (accion === 'reset') {
            abrirModalResetPassword(uid);
            return;
        }
        if (accion === 'desactivar') {
            const ok = await pedirConfirmacion(
                'Desactivar usuario',
                '¿Desea desactivar a ' + usuario.nombre + '? No podrá iniciar sesión hasta que sea reactivado. Su historial de evaluaciones se conserva.'
            );
            if (!ok) return;
            await cambiarEstadoUsuario(usuario, false);
            return;
        }
        if (accion === 'reactivar') {
            const ok = await pedirConfirmacion(
                'Reactivar usuario',
                '¿Desea reactivar a ' + usuario.nombre + '? Podrá volver a iniciar sesión con su contraseña actual.'
            );
            if (!ok) return;
            await cambiarEstadoUsuario(usuario, true);
            return;
        }
        if (accion === 'eliminar') {
            const ok = await pedirConfirmacion(
                'Eliminar usuario',
                '¿Estás seguro de que deseas eliminar este usuario? Esta acción afectará su acceso al sistema.\n\n' +
                'Usuario: ' + usuario.nombre + '\n\n' +
                'Nota: la eliminación es lógica (no física): la cuenta se desactiva y deja de aparecer en la lista, pero su historial de evaluaciones se conserva. La baja física en Firebase Authentication requiere Admin SDK/plan Blaze y no se realiza.'
            );
            if (!ok) return;
            await eliminarUsuarioLogico(usuario);
        }
    }

    async function cambiarEstadoUsuario(usuario, activo) {
        if (!fbDb) {
            showAppModal('No hay conexión con Firestore.');
            return;
        }
        const adminUid = fbAuth && fbAuth.currentUser ? fbAuth.currentUser.uid : '';
        if (!activo) {
            if (usuario.uid === adminUid) {
                showAppModal('No puede desactivar su propia cuenta.');
                return;
            }
            if (esAdminPerfil(usuario)) {
                if (contarAdminsActivos() <= 1) {
                    showAppModal('No se puede desactivar la última cuenta administrativa activa.');
                    return;
                }
                showAppModal('Las cuentas administrativas no se gestionan desde esta pantalla.');
                return;
            }
        }
        try {
            const batch = fbDb.batch();
            batch.set(fbDb.collection('usuarios').doc(usuario.uid), {
                activo: activo,
                actualizado: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
            if (usuario.usuario) {
                batch.set(fbDb.collection('login').doc(usuarioDocId(usuario.usuario)), {
                    activo: activo,
                    actualizado: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
            }
            await batch.commit();
            showAppModal(activo
                ? 'Usuario reactivado correctamente.'
                : 'Usuario desactivado correctamente. No podrá iniciar sesión.');
        } catch (error) {
            console.error('Cambiar estado de usuario:', error);
            showAppModal('No se pudo actualizar el estado del usuario.\n\n' + mensajeErrorGestion(error));
        }
    }

    async function eliminarUsuarioLogico(usuario) {
        if (!fbDb) {
            showAppModal('No hay conexión con Firestore.');
            return;
        }
        const adminUid = fbAuth && fbAuth.currentUser ? fbAuth.currentUser.uid : '';
        const adminNombre = currentUser ? nombreCompletoUsuario(currentUser) : 'Administrador';
        const adminUsuario = currentUser ? normalizarUsuario(currentUser.usuario) : '';

        if (usuario.uid === adminUid) {
            showAppModal('No puede eliminar su propia cuenta.');
            return;
        }
        if (esAdminPerfil(usuario)) {
            if (contarAdminsActivos() <= 1) {
                showAppModal('No se puede eliminar la última cuenta administrativa activa.');
                return;
            }
            showAppModal('Las cuentas administrativas no se gestionan desde esta pantalla.');
            return;
        }

        const registro = normalizarRegistro(usuario.registro);
        const nombreCompleto = nombreCompletoUsuario(usuario);
        const evaluacionesConservadas = getEvaluaciones().filter(function(ev) {
            return (registro && normalizarRegistro(ev.evaluadoRegistro) === registro)
                || (nombreCompleto && (ev.evaluado || '').trim() === nombreCompleto);
        }).length;

        try {
            const ahora = firebase.firestore.FieldValue.serverTimestamp();
            const batch = fbDb.batch();
            batch.set(fbDb.collection('usuarios').doc(usuario.uid), {
                activo: false,
                eliminado: true,
                eliminadoEn: ahora,
                eliminadoPor: adminUid,
                eliminadoPorNombre: adminNombre,
                eliminadoPorUsuario: adminUsuario,
                evaluacionesConservadas: evaluacionesConservadas,
                actualizado: ahora
            }, { merge: true });
            if (usuario.usuario) {
                batch.set(fbDb.collection('login').doc(usuarioDocId(usuario.usuario)), {
                    activo: false,
                    eliminado: true,
                    eliminadoEn: ahora,
                    eliminadoPor: adminUid,
                    eliminadoPorNombre: adminNombre,
                    actualizado: ahora
                }, { merge: true });
            }
            const auditoriaRef = fbDb.collection('auditoria_eliminaciones').doc();
            batch.set(auditoriaRef, {
                tipo: 'eliminacion_logica',
                usuarioUid: usuario.uid,
                nombre: nombreCompleto,
                registro: registro,
                usuarioUsuario: normalizarUsuario(usuario.usuario),
                rol: usuario.rol || '',
                evaluacionesConservadas: evaluacionesConservadas,
                eliminadoEn: ahora,
                eliminadoPor: adminUid,
                eliminadoPorNombre: adminNombre,
                eliminadoPorUsuario: adminUsuario
            });
            await batch.commit();
            showAppModal('Usuario eliminado correctamente.\n\nSu historial de ' + evaluacionesConservadas +
                ' evaluación(es) se conserva y puede consultarse en "Eliminados / historial".');
        } catch (error) {
            console.error('Eliminar usuario:', error);
            showAppModal('No se pudo eliminar el usuario.\n\n' + mensajeErrorGestion(error));
        }
    }

    if (btnRegistrarUsuario) btnRegistrarUsuario.addEventListener('click', function() { abrirModalUsuario(null); });
    if (gestionBuscar) gestionBuscar.addEventListener('input', renderUsuariosAdmin);
    if (gestionFiltroRol) gestionFiltroRol.addEventListener('change', renderUsuariosAdmin);
    if (gestionFiltroEstado) gestionFiltroEstado.addEventListener('change', renderUsuariosAdmin);
    if (usuarioFormCancelar) usuarioFormCancelar.addEventListener('click', cerrarModalUsuario);
    if (resetPasswordCancelar) resetPasswordCancelar.addEventListener('click', cerrarModalResetPassword);

    const toggleNuevoPassword = document.getElementById('toggleNuevoPassword');
    const toggleNuevoPasswordConfirm = document.getElementById('toggleNuevoPasswordConfirm');
    const toggleResetPassword = document.getElementById('toggleResetPassword');
    const btnGenerarPassword = document.getElementById('btnGenerarPassword');
    const btnPasswordManual = document.getElementById('btnPasswordManual');
    const btnGenerarResetPassword = document.getElementById('btnGenerarResetPassword');

    if (togglePassword) togglePassword.addEventListener('click', function() { alternarPassword(loginPasswordInput, togglePassword); });
    if (toggleNuevaPassword) toggleNuevaPassword.addEventListener('click', function() { alternarPassword(nuevaPasswordInput, toggleNuevaPassword); });
    if (toggleRepetirPassword) toggleRepetirPassword.addEventListener('click', function() { alternarPassword(repetirPasswordInput, toggleRepetirPassword); });
    if (toggleNuevoPassword) toggleNuevoPassword.addEventListener('click', function() { alternarPassword(nuevoPasswordInput, toggleNuevoPassword); });
    if (toggleNuevoPasswordConfirm) toggleNuevoPasswordConfirm.addEventListener('click', function() { alternarPassword(nuevoPasswordConfirmInput, toggleNuevoPasswordConfirm); });
    if (toggleResetPassword) toggleResetPassword.addEventListener('click', function() { alternarPassword(resetPasswordInput, toggleResetPassword); });
    if (btnGenerarPassword) btnGenerarPassword.addEventListener('click', usarPasswordGenerada);
    if (btnPasswordManual) btnPasswordManual.addEventListener('click', prepararPasswordManual);
    if (btnGenerarResetPassword) btnGenerarResetPassword.addEventListener('click', function() {
        if (resetPasswordInput) {
            resetPasswordInput.value = generarPasswordTemporal();
            resetPasswordInput.type = 'text';
            actualizarIconoPassword(toggleResetPassword, true);
        }
    });

    if (usuarioForm) {
        usuarioForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            limpiarErrorUsuario();
            const editandoUid = usuarioEditandoUid;
            const nombrePila = nombreLimpio(nuevoNombreInput ? nuevoNombreInput.value : '');
            const apellido = nombreLimpio(nuevoApellidoInput ? nuevoApellidoInput.value : '');
            const nombre = [nombrePila, apellido].filter(Boolean).join(' ');
            const registro = normalizarRegistro(nuevoRegistroInput ? nuevoRegistroInput.value : '');
            const rol = nuevoRolSelect ? nuevoRolSelect.value : 'Auxiliar';
            const carrera = String(nuevaCarreraSelect ? nuevaCarreraSelect.value : '').trim() || CARRERA_SISTEMAS;

            if (!nombrePila) {
                mostrarErrorUsuario('Ingrese el nombre.');
                return;
            }
            if (!apellido) {
                mostrarErrorUsuario('Ingrese el apellido.');
                return;
            }
            if (!registro) {
                mostrarErrorUsuario('Ingrese el número de registro.');
                return;
            }
            if (!validarRegistroTexto(registro)) {
                mostrarErrorUsuario('El registro solo puede contener letras, números y guiones.');
                return;
            }
            if (ROLES_PERMITIDOS.indexOf(rol) < 0) {
                mostrarErrorUsuario('Seleccione un rol válido: Auxiliar o Administrativo.');
                return;
            }
            if (!carrera) {
                mostrarErrorUsuario('Seleccione la carrera.');
                return;
            }

            if (usuarioFormGuardar) usuarioFormGuardar.disabled = true;
            try {
                if (!fbDb) throw new Error('Firebase no está disponible. Verifique su conexión.');

                if (editandoUid) {
                    const actual = usuarioPorUid(editandoUid);
                    if (!actual) throw new Error('El usuario ya no existe.');
                    await verificarUnicidad(registro, actual.usuario, editandoUid);
                    const batch = fbDb.batch();
                    batch.set(fbDb.collection('usuarios').doc(editandoUid), {
                        nombre: nombre,
                        nombrePila: nombrePila,
                        apellido: apellido,
                        registro: registro,
                        rol: rol,
                        carrera: carrera,
                        actualizado: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });
                    batch.set(fbDb.collection('login').doc(usuarioDocId(actual.usuario)), {
                        rol: rol,
                        actualizado: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });
                    if (registroDocId(registro) !== registroDocId(actual.registro)) {
                        batch.delete(fbDb.collection('registros').doc(registroDocId(actual.registro)));
                        batch.set(fbDb.collection('registros').doc(registroDocId(registro)), {
                            registro: registro,
                            uid: editandoUid,
                            usuario: actual.usuario,
                            actualizado: firebase.firestore.FieldValue.serverTimestamp()
                        });
                    }
                    await batch.commit();
                    cerrarModalUsuario();
                    showAppModal('Datos del usuario actualizados correctamente.\n\nEl historial de evaluaciones se conserva.');
                    return;
                }

                const usuario = normalizarUsuario(nuevoUsuarioInput ? nuevoUsuarioInput.value : '');
                const password = String(nuevoPasswordInput ? nuevoPasswordInput.value : '').trim();
                const confirmacion = String(nuevoPasswordConfirmInput ? nuevoPasswordConfirmInput.value : '').trim();

                if (!usuario) {
                    mostrarErrorUsuario('Ingrese el nombre de usuario para el acceso.');
                    return;
                }
                if (!validarUsuarioTexto(usuario)) {
                    mostrarErrorUsuario('El usuario debe tener entre 3 y 32 caracteres: letras, números, punto, guion o guion bajo.');
                    return;
                }
                if (password.length < 6) {
                    mostrarErrorUsuario('La contraseña debe tener al menos 6 caracteres.');
                    return;
                }
                if (password !== confirmacion) {
                    mostrarErrorUsuario('La contraseña y su confirmación no coinciden.');
                    return;
                }

                await verificarUnicidad(registro, usuario, null);
                const emailInterno = emailInternoNuevo(usuario);
                await conCuentaSecundaria(emailInterno, password, async function(uid) {
                    const batch = fbDb.batch();
                    batch.set(fbDb.collection('usuarios').doc(uid), {
                        usuario: usuario,
                        nombre: nombre,
                        nombrePila: nombrePila,
                        apellido: apellido,
                        registro: registro,
                        rol: rol,
                        carrera: carrera,
                        activo: true,
                        eliminado: false,
                        passwordCambiada: false,
                        emailInterno: emailInterno,
                        creadoEn: firebase.firestore.FieldValue.serverTimestamp(),
                        actualizado: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    batch.set(fbDb.collection('login').doc(usuarioDocId(usuario)), {
                        usuario: usuario,
                        email: emailInterno,
                        uid: uid,
                        rol: rol,
                        activo: true,
                        eliminado: false,
                        actualizado: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    batch.set(fbDb.collection('registros').doc(registroDocId(registro)), {
                        registro: registro,
                        uid: uid,
                        usuario: usuario,
                        actualizado: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    await batch.commit();
                });

                cerrarModalUsuario();
                showAppModal('Usuario registrado correctamente.\n\nNombre: ' + nombre +
                    '\nUsuario: ' + usuario +
                    '\nRegistro: ' + registro +
                    '\nRol: ' + rol +
                    '\nCarrera: ' + carrera +
                    '\nContraseña temporal: ' + password +
                    '\n\nEl usuario deberá cambiar esta contraseña en su primer inicio de sesión.');
            } catch (error) {
                console.error('Guardar usuario:', error);
                mostrarErrorUsuario(mensajeErrorGestion(error));
            } finally {
                if (usuarioFormGuardar) usuarioFormGuardar.disabled = false;
            }
        });
    }

    if (resetPasswordForm) {
        resetPasswordForm.addEventListener('submit', async function(e) {
            e.preventDefault();
            limpiarErrorReset();
            const usuario = usuarioPorUid(usuarioResetUid);
            const password = String(resetPasswordInput ? resetPasswordInput.value : '').trim();
            if (!usuario) {
                mostrarErrorReset('No se encontró el usuario seleccionado.');
                return;
            }
            if (password.length < 6) {
                mostrarErrorReset('La contraseña debe tener al menos 6 caracteres.');
                return;
            }
            const boton = document.getElementById('resetPasswordGuardar');
            if (boton) boton.disabled = true;
            try {
                if (!fbDb) throw new Error('Firebase no está disponible. Verifique su conexión.');
                const emailNuevo = emailInternoNuevo(usuario.usuario);
                await conCuentaSecundaria(emailNuevo, password, async function(nuevoUid) {
                    const batch = fbDb.batch();
                    batch.set(fbDb.collection('usuarios').doc(nuevoUid), {
                        usuario: usuario.usuario,
                        nombre: usuario.nombre,
                        nombrePila: usuario.nombrePila || '',
                        apellido: usuario.apellido || '',
                        registro: usuario.registro,
                        rol: usuario.rol,
                        activo: true,
                        eliminado: false,
                        passwordCambiada: false,
                        emailInterno: emailNuevo,
                        reemplazaA: usuario.uid,
                        creadoEn: firebase.firestore.FieldValue.serverTimestamp(),
                        actualizado: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    batch.set(fbDb.collection('usuarios').doc(usuario.uid), {
                        activo: false,
                        eliminado: true,
                        reemplazadoPor: nuevoUid,
                        actualizado: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });
                    batch.set(fbDb.collection('login').doc(usuarioDocId(usuario.usuario)), {
                        usuario: usuario.usuario,
                        email: emailNuevo,
                        uid: nuevoUid,
                        rol: usuario.rol,
                        activo: true,
                        eliminado: false,
                        actualizado: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });
                    batch.set(fbDb.collection('registros').doc(registroDocId(usuario.registro)), {
                        registro: usuario.registro,
                        uid: nuevoUid,
                        usuario: usuario.usuario,
                        actualizado: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });
                    await batch.commit();
                });
                cerrarModalResetPassword();
                showAppModal('Contraseña restablecida correctamente.\n\nUsuario: ' + usuario.usuario +
                    '\nNueva contraseña temporal: ' + password +
                    '\n\nEl usuario deberá cambiarla en su próximo inicio de sesión. Su historial de evaluaciones se conserva.');
            } catch (error) {
                console.error('Restablecer contraseña:', error);
                mostrarErrorReset(mensajeErrorGestion(error));
            } finally {
                if (boton) boton.disabled = false;
            }
        });
    }

    const navExportar = document.getElementById("navExportar");
    if (navExportar) {
        navExportar.addEventListener("click", async function(e) {
            e.preventDefault();
            await exportarExcel();
        });
    }

    renderEvaluados();
    actualizarProgresoAreas();
    actualizarEstadoEvaluacion();

    
    if (verPreguntasBtn) {
        verPreguntasBtn.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            activarSoloLectura();
        });
    }

    if (cerrarSoloLecturaBtn) {
        cerrarSoloLecturaBtn.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            cerrarSoloLectura();
        });
    }

    if (guardarBtn) {
        guardarBtn.addEventListener('click', async function() {
            if (modoSoloLectura) return;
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
                showAppModal('Por favor, califique todas las preguntas del cuestionario antes de guardar.');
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
            if (count === 0) {
                showAppModal('El cuestionario no tiene preguntas configuradas. Contacte al Jefe de Laboratorio.');
                return;
            }
            const promedio = totalPuntos / count;
            const areas = {};
            obtenerCatalogoPreguntas().forEach(function(area) {
                let s = 0, c = 0;
                area.items.forEach(function(item) {
                    const inp = document.querySelector('input.question-score[name="' + CSS.escape(item.id) + '"]');
                    if (inp && inp.value !== '') {
                        s += parseInt(inp.value, 10);
                        c++;
                    }
                });
                areas[area.key] = c > 0 ? Number((s / c).toFixed(2)) : 0;
            });
            const respuestas = {};
            questionScores.forEach(input => {
                if (input && input.name && input.value !== '') {
                    respuestas[input.name] = parseInt(input.value, 10);
                }
            });
            if (!currentUser) {
                showAppModal('Debe iniciar sesión para registrar una evaluación.');
                return;
            }
            const evaluadoObj = AUXILIARES_ROSTER.find(function(a) { return a.nombre === auxiliar; }) || {
                uid: null,
                registro: '',
                nombre: auxiliar
            };
            const periodo = periodoActual();
            if (evaluacionYaRegistrada(currentUser, evaluadoObj, periodo)) {
                showAppModal('Este auxiliar ya cuenta con una evaluación registrada para el período correspondiente.');
                return;
            }
            const clave = claveEvaluacion(currentUser.usuario, evaluadoObj.registro || auxiliar, periodo);
            const registro = {
                evaluado: auxiliar,
                evaluadoUid: evaluadoObj.uid || null,
                evaluadoRegistro: evaluadoObj.registro || '',
                evaluador: currentUser.nombre || 'Desconocido',
                evaluadorUsuario: currentUser.usuario || '',
                evaluadorRol: currentUser.rol || '',
                promedio: Number(promedio.toFixed(2)),
                fecha: new Date().toISOString(),
                areas: areas,
                respuestas: respuestas,
                periodo: periodo,
                clave: clave
            };

            const uid = fbAuth && fbAuth.currentUser ? fbAuth.currentUser.uid : null;

            guardarBtn.disabled = true;
            try {
                if (!fbDb || !syncEvaluacionesActiva) {
                    throw new Error('Sin sesión activa o conexión con Firestore.');
                }
                await fbDb.runTransaction(async function(transaccion) {
                    const claveRef = fbDb.collection('evaluaciones_clave').doc(clave);
                    const claveSnap = await transaccion.get(claveRef);
                    if (claveSnap.exists) {
                        const duplicado = new Error('evaluacion-duplicada');
                        duplicado.code = 'evaluacion-duplicada';
                        throw duplicado;
                    }
                    const nuevaRef = fbDb.collection('evaluaciones').doc();
                    transaccion.set(nuevaRef, evaluacionAFirestore(registro, uid));
                    transaccion.set(claveRef, {
                        clave: clave,
                        periodo: periodo,
                        evaluadorUid: uid,
                        evaluadorUsuario: registro.evaluadorUsuario,
                        evaluadoUid: registro.evaluadoUid,
                        evaluadoRegistro: registro.evaluadoRegistro,
                        evaluado: registro.evaluado,
                        evaluacionId: nuevaRef.id,
                        creadoEn: firebase.firestore.FieldValue.serverTimestamp()
                    });
                });
                filtrarAutoEvaluacion(currentUser.nombre);
                showAppModal('Evaluación guardada correctamente');
                limpiarEvaluacion();
                eliminarBorradorEvaluacion();
            } catch (error) {
                console.error('Guardar evaluación:', error);
                if (error && error.code === 'evaluacion-duplicada') {
                    showAppModal('Este auxiliar ya cuenta con una evaluación registrada para el período correspondiente.');
                } else {
                    showAppModal('No se pudo guardar la evaluación en la nube.\n\nVerifique su conexión e intente de nuevo.');
                }
            } finally {
                guardarBtn.disabled = false;
            }
        });
    }
    
    function limpiarEvaluacion() {
        auxiliarDeRespuestas = '';
        if (auxiliarSelect) auxiliarSelect.value = "";
        if (auxiliarInput) auxiliarInput.value = "";
        limpiarRespuestasEvaluacion();
        if (puntajeGlobal) puntajeGlobal.textContent = '0.0';
        actualizarProgresoAreas();
        actualizarEstadoEvaluacion();
        if (currentUser) {
            filtrarAutoEvaluacion(currentUser.nombre);
        }
    }

    // El HTML base sólo contiene el contenedor del cuestionario. Se puebla con
    // el catálogo de respaldo y onSnapshot lo reemplaza en cuanto Firestore
    // devuelve configuracion/cuestionario.
    renderizarFormularioEvaluacion();
    actualizarProgresoAreas();
    actualizarVistaGestion();
});
