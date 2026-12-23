# Mirrow

Mirrow reconoce «Saltar», «Omitir», «Skip», «Skip ad» y «Skip ads» durante la reproducción de YouTube o YouTube Music. Pulsa el botón habilitado una vez por aparición. Las cuentas regresivas y «Skip intro» no activan el clic.

En la extensión 1.2.0 y en el reproductor de Mirrow 1.6, la detección de un anuncio baja el [volumen del video](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/volume) al 20 % del nivel previo. El ajuste termina cuando desaparecen las señales del anuncio o se detiene el detector. Si cambias el volumen, se respeta tu ajuste. Los videos silenciados continúan en silencio. El navegador puede impedir el cambio de volumen, en particular en dispositivos móviles.

## Descarga de Mirrow para Android

[Abre Mirrow en tu teléfono](https://devnnex.github.io/MIRROW-ONE-TOUCE.COM/) y toca **Instalar para Android**. Para entrar desde la web, abre [Tu cuenta](https://mirrow-production.up.railway.app/acceso). El APK requiere Android 9 o posterior y WebView actualizado. El detector requiere una cuenta y un pago aprobado en el entorno de prueba.

La web usa la plantilla `index.html` de la raíz. Con Node.js 24 y las dependencias instaladas, `npm run build:pages` genera `dist/pages/index.html` y sus recursos con rutas relativas. Toma el instalador de `dist/android/Mirrow-Android.apk` si corresponde a la versión publicada o lo obtiene de GitHub Releases. Comprueba el tamaño y el SHA-256 registrados en `android/release.json` antes de incluirlo. Cada push a `main` ejecuta `npm run test:pages` y publica únicamente `dist/pages` mediante [GitHub Actions](.github/workflows/pages.yml).

GitHub Pages [aloja contenido estático](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) y [limita el uso comercial](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). El panel, la PWA, las cuentas, los pagos, la emisión de licencias y los complementos del navegador requieren la aplicación con su propio servidor.

## Empezar en un computador

1. Sigue los pasos para [ejecutar desde el código](#ejecutar-desde-el-código). En Windows también puedes abrir **Iniciar Mirrow.cmd** después de compilar. Con el servidor en marcha, entra en [la portada local](http://127.0.0.1:48731/) o en [el panel](http://127.0.0.1:48731/app).
2. Para probar el detector en localhost sin configurar Wompi, usa el modo de prueba local. Para probar una compra en sandbox, elige un plan y crea tu cuenta.
3. En Chrome o Edge abre `chrome://extensions` o `edge://extensions`. Activa el modo para desarrolladores y carga la carpeta **extension** descomprimida. También se puede descargar el ZIP desde el panel y extraerlo. Conserva la carpeta elegida. [Guía de Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world).
4. Actualiza las pestañas de Mirrow y YouTube en ese perfil. Pulsa el botón de encendido del panel. Puedes cerrar el panel si solo usas la lectura directa. Para pausar, vuelve a pulsar el botón.
5. **Instalar app** añade el panel como PWA. Cuando quieras lectura visual, pulsa **Compartir** y elige una pestaña de YouTube con el detector encendido. Pulsa **Detener** o termina la captura en el navegador. El permiso se solicita en cada sesión según [la API de captura](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia).

Desde la extensión 1.1.0 pulsa el icono de Mirrow para ver el panel emergente, pausar o reanudar sin cambiar de pestaña. La primera activación requiere tu panel web. Para actualizar una instalación manual, extrae el ZIP en la misma carpeta, pulsa **Recargar** en la página de extensiones y recarga Mirrow y YouTube. Usa un solo complemento y el mismo servidor que emitió tu plan.

El complemento y el reproductor integrado de Android cuentan un salto si, después del clic, desaparece el control y se observa una salida del anuncio o un cambio del video o de su posición. Se descartan clics sin efecto, cambios de página y respuestas tardías. Es una estimación local, por lo que puede omitir saltos que no tengan una señal clara. Se inicia un contador independiente de los intentos de versiones anteriores.

La dirección 127.0.0.1 apunta al dispositivo donde se abre. El teléfono no alcanza el servidor del PC mediante esa dirección. Para usar la web desde otros equipos se necesita servirla en un origen HTTPS accesible desde ellos. La versión móvil nativa de prueba se puede transferir por archivo sin publicar la web.

## Android dentro de Mirrow

1. Instala el APK firmado en Android 9 o posterior. Si ya utilizabas la beta firmada, elige **Actualizar**. Al descargar el instalador fuera de una tienda, Android puede solicitar una confirmación de seguridad. Comprueba siempre el origen de la descarga.
2. Si tu plan está vigente, inicia sesión en la app con el correo y la contraseña de la compra. Si ya estás conectado, verás **Miembro Plus**, tu plan y la fecha de vencimiento. Para registrarte o comprar, usa **Crear cuenta o elegir un plan** en el navegador y vuelve con **Continuar en la app**.
3. Pulsa **Activar Mirrow** y elige un video público en YouTube web. Puedes pausar los saltos sin interrumpir el video o volver a tu cuenta con el botón **Mirrow**. Al salir de la vista de video se detiene la detección interna.

El reproductor usa [Android System WebView](https://developer.android.com/develop/ui/views/layout/webapps/webview) y necesita una versión actualizada con acceso a Internet. No requiere Accesibilidad ni permiso para compartir pantalla. Se admiten las páginas HTTPS de YouTube y una página de consentimiento. El detector verifica el origen, la reproducción y la visibilidad del botón. No hay puente desde la página a las credenciales de la app. YouTube gestiona las búsquedas y la reproducción. Algunos videos requieren entrar en Google, una función que [Google limita en vistas web integradas](https://developers.google.com/identity/siwg/best-practices). Los controles dibujados sin texto o cubiertos pueden impedir la detección.

La app envía el inicio de sesión por HTTPS a Mirrow y conserva una sesión de consulta del plan cifrada con Android Keystore. La contraseña no se almacena en la app. Un plan vigente permite recibir una licencia de hasta 24 horas, sin superar el vencimiento del plan ni de la sesión. Los controles del navegador y el pago de Wompi conservan su propio flujo de autorización.

## Control opcional de la app externa

En este modo, activa **Bajar volumen en anuncios** si quieres que Mirrow ajuste el volumen. Android [comparte el volumen multimedia entre las aplicaciones](https://developer.android.com/media/platform/output), por lo que esta opción se inicia desactivada. Se usa el paso más cercano al 20 % que siga siendo audible. Se omite la restauración si el nivel o la salida han cambiado. Un dispositivo con volumen fijo puede impedir el ajuste. Si Android termina el proceso durante el anuncio, puede ser necesario recuperar el volumen manualmente.

Para automatizar la app independiente de YouTube o YouTube Music elige **Usar la app externa de YouTube** y **Activar control externo**. Revisa el aviso antes de confirmar el permiso de [Accesibilidad](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService). Mirrow espera cinco minutos mientras vuelves de Ajustes. Usa **Pausar control externo** para detenerlo. Si tenías el modo externo activo en la versión anterior, puedes pausarlo desde ese mismo menú.

Si Honor o Redmi restringen el acceso, consulta la [guía de Google sobre ajustes restringidos](https://support.google.com/android/answer/12623953?hl=es). El reproductor de Mirrow seguirá disponible. La detección externa comprueba la ventana activa, el bloqueo y la señal de audio de Android. Esa señal es global y puede fallar si el video se reproduce en silencio. En Android 9 solo se leen botones accesibles.

### Lectura visual opcional

| Versión | Cuando falta la etiqueta del botón |
| --- | --- |
| Android 10 | Con Mirrow activo, toca **Añadir lectura visual** y autoriza [compartir pantalla](https://developer.android.com/media/grow/media-projection) por sesión. La notificación permite detenerla. Se cierra al apagar la pantalla o pausar Mirrow. |
| Android 11 a 13 | Si eliges **Con lectura visual**, Android entrega una captura de la pantalla completa. Mirrow recorta la zona de YouTube antes del reconocimiento. |
| Android 14 en adelante | Con lectura visual, Mirrow solicita una captura de la ventana de YouTube. |

[ML Kit incluido en el APK](https://developers.google.com/ml-kit/vision/text-recognition/v2/android) reconoce el texto en memoria. Las imágenes no se almacenan ni se transmiten. Si falta la etiqueta, Mirrow busca un botón en la posición del texto. Para el toque por coordenadas exige dos lecturas estables en la zona derecha, contexto publicitario y una nueva comprobación de la ventana. Puede haber falsos positivos. Las superposiciones, una ventana protegida o una interfaz diferente pueden impedir la lectura.

Las pruebas de Robolectric cubren el acceso a la cuenta, la apertura del reproductor, el vencimiento y el modo externo en los niveles de API 28 a 37. Sigue pendiente probar la detección sobre anuncios reales en teléfonos físicos. Si tu APK anterior era de depuración y tiene otra firma, Android pedirá quitar esa versión para instalar la beta firmada.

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

Se usan JDK 21 (para las pruebas hasta Android 17), Gradle 8.11.1, Android SDK 35 y Build Tools 35.0.0. Instala las dependencias con `npm ci` para que Gradle genere el detector del reproductor con Node.js y esbuild. Con la web compilada, usa la URL HTTPS de la instalación que emitirá las sesiones de Android. La app no admite acceso HTTP.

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
