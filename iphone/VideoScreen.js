import React,{useEffect,useRef,useState} from "react";
import {AppState,Pressable,Text,View} from "react-native";
import {WebView} from "react-native-webview";
import detector from "./generated/player";

const home="https://m.youtube.com/?hl=es";
const youtube=url=>/^https:\/\/(?:m\.|www\.)?youtube\.com\//.test(url);
const consent=url=>/^https:\/\/consent\.youtube\.com\//.test(url);
const release="window[Symbol.for('co.mirrow.iphone')]?.release();true;";
const tick="window[Symbol.for('co.mirrow.iphone')]?.tick();true;";

export default function Player({active,toggle,close,onSkip,expires}) {
  const video=useRef(null);
  const [page,setPage]=useState("");
  const [audio,setAudio]=useState("normal");
  const [failed,setFailed]=useState(false);
  const [foreground,setForeground]=useState(AppState.currentState==="active");
  const [canGoBack,setCanGoBack]=useState(false);
  const lastSkip=useRef(0);
  const enabled=active && foreground && !failed && youtube(page);
  useEffect(()=>{
    const listener=AppState.addEventListener("change",s=>setForeground(s==="active"));
    return ()=>listener.remove();
  },[]);
  useEffect(()=>{
    const web=video.current;
    if (!web || !enabled || Date.now()>=expires) {setAudio("normal");return;}
    web.injectJavaScript(detector);
    const timer=setInterval(()=>{
      if (Date.now()>=expires || AppState.currentState!=="active") {
        clearInterval(timer);
        web.injectJavaScript(release);
      } else web.injectJavaScript(tick);
    },220);
    return ()=>{ clearInterval(timer);web.injectJavaScript(release); };
  },[enabled,page,expires]);
  function message({nativeEvent:{url,data}}) {
    if (!enabled || !youtube(url) || Date.now()>=expires || typeof data!=="string" || data.length>120) return;
    let signal;
    try { signal=JSON.parse(data); } catch { return; }
    if (signal?.kind!=="mirrow-status" || !["normal","low"].includes(signal.audio)) return;
    setAudio(signal.audio);
    if (signal.skipped===true && Date.now()-lastSkip.current>800) {
      lastSkip.current=Date.now(); onSkip();
    }
  }
  const link={color:"#c93708",fontWeight:"600",fontSize:16,padding:12};
  const state=!active?"En pausa":audio==="low"?"Volumen bajo":"Activo";
  return <View style={{flex:1}}>
    <View style={{flexDirection:"row",alignItems:"center",minHeight:52}}>
      <Pressable accessibilityRole="button" onPress={close}><Text style={link}>‹ Mirrow</Text></Pressable>
      <Text style={{flex:1,textAlign:"center",fontSize:12,color:active?"#126443":"#605d59",fontWeight:"600"}}>{state}</Text>
      <Pressable accessibilityRole="button" onPress={toggle}><Text style={link}>{active?"Pausar":"Activar"}</Text></Pressable>
    </View>
    {failed?<View style={{padding:28}}>
      <Text>El reproductor no pudo cargar YouTube. Revisa tu conexión.</Text>
      <Pressable onPress={()=>{setFailed(false);setPage("");}}><Text style={link}>Reintentar</Text></Pressable>
    </View>:<WebView ref={video} source={{uri:home}} originWhitelist={["*"]} style={{flex:1}}
      onShouldStartLoadWithRequest={r=>youtube(r.url) || consent(r.url) ||
        (r.isTopFrame===false && (r.url==="about:blank" || r.url.startsWith("https://")))}
      onOpenWindow={()=>{}}
      allowsInlineMediaPlayback allowsBackForwardNavigationGestures allowsFullscreenVideo
      allowsLinkPreview={false} allowsPictureInPictureMediaPlayback={false}
      incognito sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
      mediaCapturePermissionGrantType="deny" mediaPlaybackRequiresUserAction
      onLoadStart={()=>setPage("")} onLoadEnd={e=>setPage(e.nativeEvent.url)}
      onNavigationStateChange={r=>setCanGoBack(r.canGoBack)} onMessage={message}
      onContentProcessDidTerminate={()=>setFailed(true)} onError={()=>setFailed(true)}/>}
    {canGoBack && !failed && <Pressable onPress={()=>video.current?.goBack()}><Text style={link}>‹ Volver en YouTube</Text></Pressable>}
  </View>;
}
