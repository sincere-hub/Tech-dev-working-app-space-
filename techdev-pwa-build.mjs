import { readFile,writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

export default function techdevPwaBuild(){
  let config;
  const buildId=randomUUID();
  return {
    name:"techdev-pwa-build",
    apply:"build",
    configResolved(resolved){config=resolved;},
    async writeBundle(){
      const path=resolve(config.root,config.build.outDir,"legion-push-sw.js");
      const worker=await readFile(path,"utf8");
      await writeFile(path,worker.replace(/\n\/\/ TECHDEV_DEPLOYMENT_ID: [^\n]*\n?$/,"")+"\n// TECHDEV_DEPLOYMENT_ID: "+buildId+"\n");
    }
  };
}
