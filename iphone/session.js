import * as SecureStore from "expo-secure-store";

const site="https://mirrow-production.up.railway.app";
const key="co.mirrow.ios.test";
const options={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};

export async function savedSession() {
  const raw=await SecureStore.getItemAsync(key,options);
  if (!raw) return null;
  const value=JSON.parse(raw);
  return /^[\w-]{43}$/.test(value?.token) ? value : null;
}

let queue=Promise.resolve();
export function saveSession(value) {
  // Encolar las escrituras evita recuperar una sesión cerrada al tocar dos veces.
  queue=queue.catch(()=>{}).then(()=>value
    ? SecureStore.setItemAsync(key,JSON.stringify(value),options)
    : SecureStore.deleteItemAsync(key,options));
  return queue;
}

export async function request(action,token,form) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),16000);
  try {
    const response=await fetch(site+"/api/ios/"+action,{
      method:action==="status"?"GET":"POST",
      redirect:"error",credentials:"omit",cache:"no-store",signal:controller.signal,
      headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
      ...(action!=="status"?{body:JSON.stringify(form || {})}:{})
    });
    if (response.status===401) throw Object.assign(Error(action==="login"?
      "Revisa el correo y la contraseña.":"Tu sesión venció. Inicia sesión de nuevo."),{signedOut:true});
    if (response.status===429) throw Error("Espera unos minutos antes de volver a intentarlo.");
    if (!response.ok) throw Error("No se pudo consultar tu cuenta. Comprueba los datos e inténtalo de nuevo.");
    const data=await response.json();
    if (action!=="logout" && (data.environment!=="test" || typeof data.email!=="string" ||
        !Number.isFinite(data.validUntil) || !Number.isFinite(data.until) ||
        (action==="login" && !/^[\w-]{43}$/.test(data.token)))) throw Error("No pudimos verificar esta cuenta.");
    return data;
  } catch (error) {
    if (error.name==="AbortError" || error.name==="TypeError") throw Error("Comprueba tu conexión e inténtalo de nuevo.");
    throw error;
  } finally { clearTimeout(timer); }
}
