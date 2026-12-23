import React,{useEffect,useRef,useState} from "react";
import { registerRootComponent } from "expo";
import { Alert,AppState,Image,KeyboardAvoidingView,Linking,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,View } from "react-native";
import { SafeAreaProvider,SafeAreaView } from "react-native-safe-area-context";
import Player from "./VideoScreen";
import { request,savedSession,saveSession } from "./session";

const ink="#1d1c1a",muted="#605d59",orange="#c93708",green="#126443";
const date=t=>new Date(t).toLocaleDateString("es-CO",{day:"numeric",month:"long",year:"numeric"});
const time=t=>t?new Date(t).toLocaleTimeString("es-CO",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}):"—";
const valid=account=>!!account?.plus && Math.min(account.until,account.validUntil)>Date.now();
function Link({children,onPress,disabled,primary}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({pressed})=>[s.link,primary&&s.primary,{opacity:disabled?.45:pressed?.7:1}]}>
    <Text style={{fontSize:16,fontWeight:"600",color:primary?"white":orange,textAlign:"center"}}>{children}</Text>
  </Pressable>;
}

function App() {
  const [local,setLocal]=useState(null);
  const session=useRef(null);
  const [account,setAccount]=useState(null);
  const [email,setEmail]=useState(""), [password,setPassword]=useState("");
  const [busy,setBusy]=useState(true),[notice,setNotice]=useState("");
  const [page,setPage]=useState("home");
  const generation=useRef(0);
  const plus=valid(account);
  const active=plus && !!local?.on;
  function persist(value) {
    session.current=value;
    setLocal(value);
    saveSession(value).catch(()=>setNotice("No pudimos guardar la sesión en este iPhone."));
  }
  function logout() {
    const token=session.current?.token;
    generation.current++;
    setPage("home");setAccount(null);persist(null);
    setPassword("");setEmail("");setBusy(false);setNotice("");
    if (token) request("logout",token).catch(()=>{});
  }
  async function authenticate(stored,form) {
    const id=++generation.current;
    setBusy(true);setNotice("");
    try {
      const data=await request(stored?"status":"login",stored?.token,form);
      if (id!==generation.current) return;
      const value=stored ? (session.current || stored) : {token:data.token,on:false,count:0,last:0};
      setAccount(data);setPassword("");
      if (!valid(data)) setPage("home");
      persist({...value,on:valid(data) && value.on});
    } catch (err) {
      if (id!==generation.current) return;
      if (err.signedOut) logout();
      else if (stored && !session.current) { session.current=stored;setLocal(stored); }
      setNotice(err.message);
    } finally { if (id===generation.current) setBusy(false); }
  }
  useEffect(()=>{
    let mounted=true;
    savedSession().then(value=>{
      if (!mounted) return;
      if (value) authenticate(value);
      else setBusy(false);
    }).catch(()=>{ if (mounted) setBusy(false); });
    const subscription=AppState.addEventListener("change",state=>{
      if (state==="active" && session.current) authenticate(session.current);
    });
    return ()=>{mounted=false;subscription.remove();generation.current++;};
  },[]);
  useEffect(()=>{
    if (!valid(account)) return;
    const remaining=Math.min(account.until,account.validUntil)-Date.now();
    const expire=setTimeout(()=>{
      setPage("home");setAccount(null);
      if (session.current) authenticate(session.current);
    },Math.max(1,remaining));
    const sync=setTimeout(()=>{if (session.current) authenticate(session.current);},Math.max(1000,remaining-60000));
    return ()=>{clearTimeout(expire);clearTimeout(sync);};
  },[account]);
  function toggle() {
    if (!valid(account)) {setPage("profile");return;}
    persist({...session.current,on:!session.current.on});
  }
  function skip() {
    const current=session.current;
    if (valid(account) && current?.on) persist({...current,count:current.count+1,last:Date.now()});
  }
  const label=!plus?"Ver mi plan":active?"Pausar Mirrow":"Activar Mirrow";
  return <SafeAreaView style={s.screen}>
    <StatusBar barStyle="dark-content"/>
    {page==="video" && plus ?
      <Player active={active} toggle={toggle} close={()=>setPage("home")} onSkip={skip} expires={Math.min(account.validUntil,account.until)}/> :
    <KeyboardAvoidingView behavior="padding" style={{flex:1}}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <View style={s.row}>
          <View style={s.brand}><Image source={require("./generated/mark.png")} style={s.logo}/><Text style={s.name}>Mirrow</Text></View>
          {local && <Text style={[s.badge,active && {color:green,backgroundColor:"#e0f4ea"}]}>●  {active?"Activo":plus?"En pausa":!account?"Revisando":"Sin plan"}</Text>}
        </View>
        {!local ? <>
          <Text style={s.title}>Entra a Mirrow</Text>
          <Text style={s.copy}>Usa el correo de tu cuenta Plus.</Text>
          <Text style={s.label}>Correo electrónico</Text>
          <TextInput style={s.field} value={email} onChangeText={setEmail} keyboardType="email-address"
            textContentType="username" autoCapitalize="none" autoCorrect={false} maxLength={254}/>
          <Text style={s.label}>Contraseña</Text>
          <TextInput style={s.field} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" maxLength={128}/>
          <Link primary disabled={busy || !email.trim() || !password}
            onPress={()=>authenticate(null,{email:email.trim(),password})}>{busy?"Conectando…":"Iniciar sesión"}</Link>
          <Link disabled={busy} onPress={()=>Linking.openURL("https://mirrow-production.up.railway.app/acceso")}>Crear cuenta o ver planes</Link>
          <Text style={s.foot}>Beta de iPhone · Wompi de prueba, sin cobros reales.</Text>
        </> : page==="profile" ? <>
          <Text style={s.title}>Mi perfil</Text>
          <Text style={s.copy}>{account?.email || "Verifica tu conexión para consultar la cuenta."}</Text>
          <View style={s.profile}>
            <Text style={s.strong}>{plus?"Miembro Plus":account?.until?"Plan vencido":"Mi membresía"}</Text>
            {account?.plan && <Text style={s.copy}>Plan {account.plan} · {plus?"Vence":"Venció"} el {date(account.until)}</Text>}
            {!!account && !account.until && <Text style={s.copy}>Entra con la cuenta de tu pago de prueba aprobado.</Text>}
          </View>
          <Link primary disabled={busy} onPress={()=>authenticate(session.current)}>{busy?"Actualizando…":"Actualizar mi plan"}</Link>
          <Link onPress={()=>setPage("home")}>Volver a Mirrow</Link>
          <Link onPress={()=>Alert.alert("¿Cerrar sesión?","Se pausará Mirrow y se eliminarán tus datos locales.",[
            {text:"Cancelar",style:"cancel"},{text:"Cerrar sesión",style:"destructive",onPress:logout}])}>Cerrar sesión</Link>
        </> : <>
          <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{checked:active}}
            onPress={toggle} style={({pressed})=>[s.ring,active && s.on,pressed && {opacity:.75}]}>
            <View style={s.arc}/><View style={s.bar}/>
          </Pressable>
          <Text style={s.title}>{active?"Mirrow activo":label}</Text>
          <Text style={s.copy}>{!plus?"Consulta el estado de tu membresía.":active?
            "Abre YouTube aquí. Mirrow pulsa «Saltar» o «Skip»; usa los botones del iPhone para ajustar el volumen.":
            "Activa los saltos automáticos dentro del reproductor de Mirrow."}</Text>
          <View style={s.stats}>
            <View style={s.stat}><Text style={s.caption}>Saltos confirmados</Text><Text style={s.number}>{local.count}</Text></View>
            <View style={s.divider}/>
            <View style={s.stat}><Text style={s.caption}>Último salto</Text><Text style={s.number}>{time(local.last)}</Text></View>
          </View>
          <View style={s.row}>
            <Link onPress={()=>setPage("profile")}>Mi perfil{plus?" · Plus":""}</Link>
            <Link disabled={!plus} onPress={()=>setPage("video")}>YouTube ↗</Link>
          </View>
          <Text style={s.foot}>El volumen de YouTube se controla con los botones físicos del iPhone.</Text>
        </>}
        {!!notice && <Text accessibilityRole="alert" style={[s.copy,{color:orange}]}>{notice}</Text>}
      </ScrollView>
    </KeyboardAvoidingView>}
  </SafeAreaView>;
}

const s=StyleSheet.create({
  screen:{flex:1,backgroundColor:"#fcfbf8"},
  content:{width:"100%",maxWidth:490,alignSelf:"center",paddingHorizontal:20,paddingTop:22,paddingBottom:40},
  row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8},
  brand:{flexDirection:"row",alignItems:"center",gap:10},logo:{width:38,height:38,borderRadius:10},
  name:{fontSize:25,fontWeight:"800",letterSpacing:-1.2,color:ink},
  badge:{fontSize:14,fontWeight:"600",color:muted,backgroundColor:"#edeae6",paddingVertical:8,paddingHorizontal:13,borderRadius:22,overflow:"hidden"},
  title:{fontSize:26,lineHeight:31,fontWeight:"700",letterSpacing:-.8,color:ink,textAlign:"center",marginTop:24},
  copy:{fontSize:16,lineHeight:23,color:muted,textAlign:"center",marginTop:9,paddingHorizontal:8},
  caption:{fontSize:14,color:muted,textAlign:"center"},number:{fontSize:23,fontWeight:"700",color:ink,textAlign:"center",marginTop:4},
  ring:{width:136,height:136,borderRadius:68,alignSelf:"center",marginTop:40,backgroundColor:"#b9b5ae",borderColor:"#edeae6",borderWidth:10,alignItems:"center",justifyContent:"center"},
  on:{backgroundColor:"#138453",borderColor:"#d9f2e4"},arc:{width:39,height:39,borderRadius:20,borderWidth:4,borderColor:"#fff",borderTopColor:"transparent",marginTop:4},
  bar:{position:"absolute",height:23,width:4,backgroundColor:"#fff",borderRadius:2,top:36},
  stats:{flexDirection:"row",backgroundColor:"#f1eee9",borderRadius:18,paddingVertical:20,marginTop:26,marginBottom:8},
  stat:{flex:1,alignItems:"center",justifyContent:"center"},divider:{width:1,backgroundColor:"#dfdad3"},
  profile:{backgroundColor:"#f1eee9",borderRadius:18,padding:18,marginTop:20},
  strong:{color:green,fontWeight:"700",textAlign:"center",fontSize:18},
  label:{fontWeight:"600",fontSize:15,color:ink,marginTop:20,marginBottom:7},
  field:{padding:14,minHeight:52,borderRadius:14,backgroundColor:"white",borderWidth:1,borderColor:"#d7d3ce",fontSize:17,color:ink},
  link:{minHeight:50,justifyContent:"center"},primary:{backgroundColor:ink,borderRadius:28,marginTop:22},
  foot:{fontSize:13,lineHeight:19,textAlign:"center",color:muted,marginTop:14}
});
registerRootComponent(()=> <SafeAreaProvider><App/></SafeAreaProvider>);
