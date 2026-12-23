import { build } from "esbuild";

// Generar una expresión sin temporizadores ni variables globales exportadas.
await build({
  entryPoints: ["android/player.js"],
  bundle: true,
  format: "iife",
  globalName: "player",
  target: "chrome70",
  minify: true,
  banner: {js: "(() => {"},
  footer: {js: "return player.scan(); })()"},
  outfile: "android/app/build/generated/mirrow/player.js"
});
