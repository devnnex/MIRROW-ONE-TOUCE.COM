# Mirrow

Mirrow automatiza un clic en «Saltar» mientras se reproduce contenido de YouTube o YouTube Music. Espera a que el control aparezca de nuevo para repetir la acción. Está diseñado para la interfaz en español y deja reproducir los anuncios que no se pueden saltar.

## Descarga de Mirrow para Android

[Abre Mirrow en tu teléfono](https://devnnex.github.io/MIRROW-ONE-TOUCE.COM/) y toca **Instalar para Android**. Para entrar desde la web, abre [Tu cuenta](https://mirrow-production.up.railway.app/acceso). El APK requiere Android 10 o posterior. El detector requiere una cuenta y un pago aprobado en el entorno de prueba.

La web usa la plantilla `index.html` de la raíz. Con Node.js 24 y las dependencias instaladas, `npm run build:pages` genera `dist/pages/index.html` y sus recursos con rutas relativas. Toma el instalador de `dist/android/Mirrow-Android.apk` si corresponde a la versión publicada o lo obtiene de GitHub Releases. Comprueba el tamaño y el SHA-256 registrados en `android/release.json` antes de incluirlo. Cada push a `main` ejecuta `npm run test:pages` y publica únicamente `dist/pages` mediante [GitHub Actions](.github/workflows/pages.yml).

GitHub Pages [aloja contenido estático](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) y [limita el uso comercial](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). El panel, la PWA, las cuentas, los pagos, la emisión de licencias y los complementos del navegador requieren la aplicación con su propio servidor.

## Empezar en un computador

1. Sigue los pasos para [ejecutar desde el código](#ejecutar-desde-el-código). En Windows también puedes abrir **Iniciar Mirrow.cmd** después de compilar. Con el servidor en marcha, entra en [la portada local](http://127.0.0.1:48731/) o en [el panel](http://127.0.0.1:48731/app).
2. Para probar el detector en localhost sin configurar Wompi, usa el modo de prueba local. Para probar una compra en sandbox, elige un plan y crea tu cuenta.
3. En Chrome o Edge abre `chrome://extensions` o `edge://extensions`. Activa el modo para desarrolladores y carga la carpeta **extension** descomprimida. También se puede descargar el ZIP desde el panel y extraerlo. Conserva la carpeta elegida. [Guía de Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world).
4. Actualiza las pestañas de Mirrow y YouTube en ese perfil. Pulsa el botón de encendido del panel. Puedes cerrar el panel si solo usas la lectura directa. Para pausar, vuelve a pulsar el botón.
5. **Instalar app** añade el panel como PWA. Cuando quieras lectura visual, pulsa **Compartir** y elige una pestaña de YouTube con el detector encendido. Pulsa **Detener** o termina la captura en el navegador. El permiso se solicita en cada sesión según [la API de captura](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia).

La dirección 127.0.0.1 apunta al dispositivo donde se abre. El teléfono no alcanza el servidor del PC mediante esa dirección. Para usar la web desde otros equipos se necesita servirla en un origen HTTPS accesible desde ellos. La versión móvil nativa de prueba se puede transferir por archivo sin publicar la web.

## Android con la app nativa de YouTube

1. Descarga e instala el APK en un teléfono con Android 10 o posterior. Si ya tienes la beta firmada, elige **Actualizar**. Abre Mirrow y toca **Activar Mirrow**.
2. Inicia sesión en el navegador con el correo de tu compra. Si aún no tienes Plus, crea tu cuenta, elige un plan y completa el pago de prueba en Wompi. Al ver **Miembro Plus**, toca **Continuar en la app**.
3. Lee el aviso. Si decides habilitar Mirrow, selecciona su servicio en **Accesibilidad** y confirma el permiso de Android. Una solicitud reciente se completa automáticamente cuando el servicio se conecta. Si pasan cinco minutos, vuelve a tocar **Activar Mirrow**.
4. Abre YouTube o YouTube Music en español y reproduce con la pantalla desbloqueada. Con un plan y permiso vigentes, usa **Pausar Mirrow** o **Activar Mirrow**. Puedes revocar Accesibilidad en Ajustes.

En Honor, Redmi o Xiaomi, consulta **Ayuda para activar Mirrow** en la app. Desde allí puedes abrir Accesibilidad o la información de la aplicación. Android y algunos fabricantes pueden restringir el permiso para APK externos. Lee [la guía de Google sobre ajustes restringidos](https://support.google.com/android/answer/12623953?hl=es) antes de decidir si confías en la aplicación. Si el administrador del dispositivo impide el acceso, el detector no podrá activarse.

La detección de botones funciona desde Android 10 y usa [AccessibilityService](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService) con los paquetes oficiales de YouTube y YouTube Music. Comprueba la ventana activa, el bloqueo y la señal de reproducción de Android. La señal de audio es global y puede no reflejar correctamente las reproducciones silenciosas. Usa Internet para consultar la cuenta y el plan.

### Lectura visual opcional

| Versión | Cuando falta la etiqueta del botón |
| --- | --- |
| Android 10 | Con Mirrow activo, toca **Añadir lectura visual** y autoriza [compartir pantalla](https://developer.android.com/media/grow/media-projection) por sesión. La notificación permite detenerla. Se cierra al apagar la pantalla o pausar Mirrow. |
| Android 11 a 13 | Si eliges **Con lectura visual**, Android entrega una captura de la pantalla completa. Mirrow recorta la zona de YouTube antes del reconocimiento. |
| Android 14 en adelante | Con lectura visual, Mirrow solicita una captura de la ventana de YouTube. |

[ML Kit incluido en el APK](https://developers.google.com/ml-kit/vision/text-recognition/v2/android) reconoce el texto en memoria. Las imágenes no se almacenan ni se transmiten. Si falta la etiqueta, Mirrow busca un botón en la posición del texto. Para el toque por coordenadas exige dos lecturas estables en la zona derecha, contexto publicitario y una nueva comprobación de la ventana. Puede haber falsos positivos. Las superposiciones, una ventana protegida o una interfaz diferente pueden impedir la lectura.

Las pruebas de Robolectric cubren el arranque, la entrada al navegador y los permisos en los niveles de API 29 a 37. Sigue pendiente probar la detección sobre anuncios reales en teléfonos físicos. Si tu APK anterior era de depuración y tiene otra firma, Android pedirá quitar esa versión para instalar la beta firmada.

## Navegadores móviles

- **iPhone**. Abre Mirrow en Safari e instala [Userscripts](https://apps.apple.com/app/id1463298887). Sigue la guía del panel para importar `/mirrow.user.js`. Abre el panel en una pestaña de Safari y usa YouTube web en ese mismo navegador. iOS aísla las apps y no permite a Mirrow pulsar controles dentro de la app nativa de YouTube. [Aislamiento de aplicaciones en iOS](https://support.apple.com/guide/security/security-of-runtime-process-sec15bfe098e/web).
- **Android web**. En Firefox instala [Violentmonkey](https://addons.mozilla.org/firefox/addon/violentmonkey/), abre el script y acepta la instalación. El panel ofrece esa ruta en **Usar en Firefox para Android**.
- Una PWA instalada puede tener almacenamiento y permisos separados. Para los scripts móviles, entra a Mirrow desde el navegador donde instalaste el gestor. No se promete reproducción con el teléfono bloqueado. [Compatibilidad móvil de captura de pantalla](https://caniuse.com/mdn-api_mediadevices_getdisplaymedia).

## Precios y pagos

Los valores se definen en `shared/plans.js`. El mensual vale $20.000 COP. El anual cuesta $180.000 COP en un solo pago, equivalente a $15.000 al mes. Ahorro del 25 % frente a 12 mensualidades. No hay cobros recurrentes. El precio de referencia observado para [YouTube Premium individual en la web de Colombia](https://www.youtube.com/premium?gl=CO&hl=es-419) fue $23.900 COP el 22 de diciembre de 2026. No se aplica a promociones ni a Premium Lite, que era más económico. Los precios de referencia se deben revisar antes de publicar.

En **sandbox** puedes usar Nequi con el número de prueba 3991111111 para una aprobación simulada. El cobro real está desactivado. La cuenta se vincula por la orden iniciada en Mirrow. La identidad del pagador introducida en Wompi no cambia la cuenta destinataria.

El navegador elige el plan. El servidor genera la referencia, calcula el importe en centavos y firma la integridad de la operación. El [widget oficial de Wompi](https://docs.wompi.co/docs/colombia/widget-checkout-web/) se abre sobre la página. Mirrow consulta la referencia mientras el comprobante esté abierto, con un límite de una hora. Si el widget no carga en HTTPS, se usa la página alojada por Wompi con retorno a `/pago`. El servidor valida el [evento firmado](https://docs.wompi.co/docs/colombia/eventos/) y consulta la [transacción](https://docs.wompi.co/docs/colombia/transacciones/) con la llave privada. El estado de la URL no activa planes. Las cuentas, las órdenes, los hashes scrypt de contraseñas y la firma de licencias se mantienen en SQLite bajo `.data`.

Para otra prueba usa [los datos oficiales de sandbox](https://docs.wompi.co/docs/colombia/datos-de-prueba-en-sandbox/). Puedes dejar el comprobante abierto. Al aprobarse, Mirrow confirma el correo, la membresía Plus, el plan y su vencimiento en hora colombiana. Si se perdió la sesión, entra con la cuenta de compra. Si cerraste la página, abre el panel con esa cuenta para recuperar la última orden pendiente en las siguientes 24 horas. También puedes visitar `/pago?id=ID_DE_LA_TRANSACCION`. Nunca introduzcas un medio de pago real en la prueba.

En **Abrir app → Mi perfil** se puede consultar la vigencia y renovar. Al vencer, se retira Plus y el detector se desactiva. Una sesión conectada de Android obtiene un permiso firmado con una vigencia máxima de 24 horas, limitada por la sesión y el plan. Abre la app con conexión para actualizarlo. El permiso se vincula a la sesión de ese teléfono. El inicio de sesión usa un navegador externo, un desafío S256 y un código de un solo uso válido durante dos minutos. El teléfono protege el token de sesión con Android Keystore. No se solicita ni se importa un archivo de activación.

### Servidor de pruebas en Railway

Usa el Dockerfile incluido con un único servicio, dominio HTTPS y un volumen persistente en `/data`. Define `APP_ORIGIN`, `PORT` (el mismo puerto que el dominio), `WOMPI_ENV=test`, las cuatro variables de Wompi del archivo de ejemplo y `LOCAL_PREVIEW=0`. Railway proporciona el punto de montaje. El proceso rechaza un despliegue sin volumen o sin pasarela. Mantén una copia privada de la base de datos para conservar las cuentas y la firma de los permisos.

Registra la URL `https://mirrow-production.up.railway.app/api/wompi/events` en el campo de eventos del sandbox del comercio de Wompi. El servidor comprueba la firma, la orden, el importe, la moneda y el identificador de la transacción. Si falla la consulta adicional a la API, el sandbox permite la notificación firmada. En producción siempre se exige la consulta autenticada.

Si falta un evento y la API de Wompi no es accesible desde Railway, el operador puede ejecutar `node --env-file=.env scripts/sandbox-sync.js` en el equipo autorizado o abrir **Confirmar pagos de prueba.cmd** para consultas periódicas. Esta opción requiere una clave Ed25519 de conciliación privada en `.data/sandbox-sync.pem` y su parte pública en formato SPKI DER codificado en base64 en `SANDBOX_SYNC_PUBLIC_KEY` en Railway. Solo se habilita en sandbox. Se consultan las referencias pendientes, se verifica la información directamente con Wompi y se firma el resultado antes de enviarlo. Los clientes no necesitan estas claves ni ejecutar la herramienta.

## Ejecutar desde el código

Instala Node.js 24 o posterior con npm. Copia `.env.example` a `.env` si deseas personalizar el entorno.

```sh
npm ci
npm run build
npm test
npm start
```

Para hacer pagos, configura las cuatro variables de Wompi del mismo entorno. Con las llaves vacías, los pagos quedan deshabilitados. Sin llaves, en localhost y con `LOCAL_PREVIEW=1`, el detector se puede probar con una licencia de 24 horas. Reinicia el servidor después de modificar el entorno o reconstruir el complemento. Recarga la extensión y las pestañas tras cualquier cambio. El servidor no entrega la raíz del proyecto.

Las pruebas de navegador usan Playwright con perfiles aislados y un reproductor controlado.

```sh
npx playwright install chromium firefox webkit
npm run test:browser
```

El script admite `CHROMIUM_PATH`, `FIREFOX_PATH` y `WEBKIT_PATH` para usar ejecutables existentes. Chromium carga la extensión real y comparte una pestaña sintética para comprobar el OCR. WebKit y Firefox usan ventanas móviles con el almacenamiento del gestor de scripts simulado. También se verificó reproducción en YouTube web real, sin un anuncio saltable en esa sesión.

### Compilar Android

Se usan JDK 21 (para las pruebas hasta Android 17), Gradle 8.11.1, Android SDK 35 y Build Tools 35.0.0. Con la web compilada, usa la URL HTTPS de la instalación que emitirá las sesiones de Android. La app no admite acceso HTTP.

```sh
node scripts/android-config.js https://mirrow-production.up.railway.app
gradle -p android :app:testDebugUnitTest :app:assembleDebug
node scripts/package-android.js
```

La configuración incorpora el origen, el ambiente y la clave pública de la instalación al APK. Para generar un APK de distribución hay que compilar y firmar la variante release y pasar su ruta a `node scripts/package-android.js`. Reinicia Mirrow después de empaquetarlo. Cambiar el origen, el entorno o la clave de firma implica recompilar los clientes. El APK no contiene credenciales de pago.

Para actualizar la descarga pública, aumenta `versionCode` y `versionName`, ejecuta `gradle -p android :app:testReleaseUnitTest :app:assembleRelease` y [firma el APK](https://developer.android.com/studio/publish/app-signing) con la misma clave de lanzamiento. Verifica la firma con `apksigner verify --verbose --print-certs`. Conserva una copia privada de la clave y sus credenciales. Publica el archivo firmado como `Mirrow-Android.apk` en una nueva versión de GitHub Releases y actualiza el dominio, entorno, clave pública, etiqueta, tamaño en bytes y SHA-256 en `android/release.json`. Ejecuta `npm run test:pages` antes de subir los cambios.

## Alcance de esta entrega

- La portada y el APK se sirven desde GitHub Pages. El servicio de pruebas se ejecuta en Railway con almacenamiento persistente. Cada despliegue mantiene su propia base de cuentas. El servidor local sigue separado del servidor de pruebas.
- Mantén separados sandbox y producción. Las sesiones y los datos de la licencia son privados. Nunca publiques `.env`, `.data`, `.runtime`, los resultados locales o el proyecto completo como sitio estático. Conserva copias de seguridad privadas de la base de datos y rota cualquier llave expuesta.
- El servicio valida la fecha de vencimiento. Si se revoca una compra mientras un cliente está desconectado, el permiso previamente emitido puede funcionar hasta que caduque o el dispositivo se sincronice. No se han implementado recuperación de contraseña, verificación de correo ni gestión remota de dispositivos.
- La imagen de portada se generó para esta app con la herramienta integrada de generación de imágenes. Se conserva el [prompt final](assets/imagen.md) y el [original](assets/escucha.png).
