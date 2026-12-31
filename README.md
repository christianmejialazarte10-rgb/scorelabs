# Sistema de Evaluación — Auxiliares de Laboratorio

Aplicación web estática orientada a la evaluación periódica y estructurada del desempeño de auxiliares de laboratorio, desarrollada con HTML5, Tailwind CSS (vía CDN) y JavaScript puro (Vanilla JS). El sistema está diseñado para desplegarse en Firebase Hosting y centralizar los registros de evaluación en la nube sin depender de almacenamiento local en el navegador.

## Descripción General del Sistema

La plataforma digitaliza el proceso de revisión de auxiliares mediante un flujo dividido en autenticación, selección de perfil, calificación por criterios y cálculo automático de resultados:

- **Control de acceso desacoplado del correo:** Los usuarios inician sesión mediante su número de registro (o perfil administrativo) y contraseña. Internamente, la aplicación resuelve la identidad contra Firebase Authentication sin exponer correos electrónicos en la interfaz.
- **Persistencia centralizada en tiempo real:** Cada evaluación creada o actualizada se almacena en Cloud Firestore, permitiendo que los cambios se reflejen entre sesiones y dispositivos autorizados.
- **Eliminación de `localStorage` para datos críticos:** Se evita guardar calificaciones o historiales en el navegador para prevenir desincronizaciones, pérdida de datos al limpiar caché o inconsistencias entre equipos.
- **Evaluación cuantitativa y dictamen automático:** El panel consolida 10 criterios puntuados del 1 al 5, calcula el promedio global de forma inmediata y clasifica el resultado como **RENOVACIÓN RECOMENDADA** (≥ 4.0) o **EN OBSERVACIÓN** (< 4.0).
- **Trazabilidad cualitativa:** Incluye un apartado de observaciones anuales para contextualizar fortalezas, incidencias operativas o planes de mejora junto con la confirmación explícita de guardado.

## Alcance del Padrón Evaluable

- El módulo contempla un padrón de **12 auxiliares de laboratorio** habilitados para selección dentro del panel (sin exponer listados nominales en la documentación pública del repositorio).

## Criterios de Evaluación

Cada auxiliar es evaluado en una escala del **1 al 5** (1 = bajo, 5 = alto) sobre los siguientes ejes:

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

## Credenciales y Seguridad

- **Identificador de acceso:** Número de registro asignado al auxiliar o rol `ADMIN`.
- **Autenticación:** Gestionada íntelegamente en Firebase Authentication.
- **Documentación sensible:** Las referencias locales de pruebas o cuentas quedan fuera del control de versiones/despliegue en archivos como `CREDENCIALES.local.md`.

## Instalación y Ejecución Local

1. Levantar un servidor HTTP local sobre la raíz del proyecto (por ejemplo, `npx http-server`) y abrir `index.html`.
2. Autenticarse con el registro y la contraseña correspondientes.
3. Elegir el auxiliar a evaluar desde el panel.
4. Asignar puntuaciones (1–5) a los criterios correspondientes a las áreas evaluadas.
5. Registrar observaciones cualitativas si es necesario.
6. Confirmar el guardado para persistir el registro en Cloud Firestore.

## Despliegue en Firebase

Proyecto configurado: `scorelabs-625a4` (sitio: https://scorelab-app.web.app)

```bash
firebase deploy --only hosting
firebase deploy --only firestore:rules