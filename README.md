# Sistema de Evaluación - Auxiliares de Laboratorio

Aplicación web completa y moderna para la evaluación de auxiliares de laboratorio, desarrollada con HTML, Tailwind CSS (CDN) y JavaScript puro. Preparada para ser alojada de forma estática en Firebase Hosting.

## Características

- **Login con Firebase Authentication**: los usuarios siguen ingresando registro + contraseña (sin correo visible)
- **Datos en la nube**: las evaluaciones se guardan en Cloud Firestore y se sincronizan en tiempo real entre dispositivos
- **Sin almacenamiento local**: todas las evaluaciones viven en Firestore; no se usa `localStorage` para datos de evaluación
- **Panel de evaluación**: Interfaz moderna y oscura inspirada en paneles de control profesionales
- **Selección de auxiliar**: Lista con 12 auxiliares de laboratorio
- **10 criterios de evaluación**: Con escala de puntuación del 1 al 5 (1 = bajo, 5 = alto)
- **Cálculo en tiempo real**: Puntaje global calculado automáticamente
- **Estado dinámico**: Muestra "RENOVACIÓN RECOMENDADA" (≥4.0) o "EN OBSERVACIÓN" (<4.0)
- **Observaciones cualitativas**: Campo para registrar observaciones anuales
- **Guardado con confirmación**: Alerta limpia al guardar la evaluación

## Auxiliares Evaluables

1. Lucas
2. Jhony
3. Gonzalo
4. Saul
5. Helen
6. Christian
7. Wilber
8. Sabrina
9. Raiban
10. Carlos
11. Andy
12. Nagely

## Criterios de Evaluación

1. Trabajo en equipo
2. Comunicación efectiva
3. Cooperación y apoyo mutuo
4. Resolución de conflictos
5. Adaptabilidad
6. Inteligencia emocional
7. Iniciativa colaborativa
8. Compromiso colectivo
9. Transferencia de conocimientos
10. Coordinación interpersonal

## Credenciales de Acceso

- Usuario: el número de registro de cada auxiliar (o `ADMIN`)
- Contraseña: la que se le asignó a cada cuenta

Las cuentas viven en **Firebase Authentication**. El detalle local de credenciales está en
`CREDENCIALES.local.md` (excluido del despliegue). El usuario nunca ve el correo interno:
la app lo deriva del registro.

## Instalación y Uso

1. Servir la carpeta con un servidor local (por ejemplo `npx http-server`) y abrir `index.html`
2. Iniciar sesión con el registro y la contraseña asignados
3. Seleccionar el auxiliar a evaluar
4. Calificar las preguntas de las 5 áreas
5. Agregar observaciones si se desea
6. Guardar la evaluación (se escribe en Firestore)

## Despliegue en Firebase

Proyecto: `scorelabs-625a4` (sitio: https://scorelab-app.web.app)

```bash
firebase deploy --only hosting
firebase deploy --only firestore:rules
```

Archivos relevantes:

- `firebase.json` / `.firebaserc`: configuración del proyecto y de Hosting
- `firestore.rules`: solo usuarios autenticados pueden leer; editar/borrar solo el administrador
- `firebase-config.js`: configuración pública del SDK web

## Tecnologías Utilizadas

- HTML5
- Tailwind CSS (CDN)
- JavaScript Vanilla
- Firebase Authentication
- Cloud Firestore
- Firebase Hosting
