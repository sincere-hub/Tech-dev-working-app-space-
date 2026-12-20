

import {useEffect} from "react";

import {restoreDeviceNotifications}
  from "../lib/pushNotifications.js";

export default function DeviceNotificationRestore({
  userId
}){

  useEffect(()=>{

    if(!userId)return;

    let last=0;

    function restore(){

      if(document.hidden || !navigator.onLine)return;

      if(Date.now()-last<5000)return;

      last=Date.now();

      restoreDeviceNotifications(userId)
        .catch(()=>{});
    }

    restore();

    window.addEventListener("focus",restore);

    window.addEventListener("online",restore);

    document.addEventListener(
      "visibilitychange",restore
    );

    return ()=>{

      window.removeEventListener(
        "focus",restore
      );

      window.removeEventListener(
        "online",restore
      );

      document.removeEventListener(
        "visibilitychange",restore
      );
    };

  },[userId]);

  return null;
}

