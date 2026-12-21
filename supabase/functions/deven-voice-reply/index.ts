import {createClient} from "npm:@supabase/supabase-js@2";
import WebSocket from "npm:ws@8";

const cors={
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Headers":
    "authorization,apikey,content-type,x-client-info",
  "Access-Control-Allow-Methods":"POST,OPTIONS"
};

function reply(status:number,body:unknown){
  return new Response(JSON.stringify(body),{
    status,
    headers:{
      ...cors,
      "Content-Type":"application/json",
      "Cache-Control":"no-store"
    }
  });
}

function makeWav(chunks:Uint8Array[]){

  const size=chunks.reduce(
    (sum,item)=>sum+item.length,0
  );

  const wav=new Uint8Array(44+size);
  const view=new DataView(wav.buffer);

  function label(offset:number,value:string){
    for(let i=0;i<value.length;i++){
      wav[offset+i]=value.charCodeAt(i);
    }
  }

  label(0,"RIFF");
  view.setUint32(4,36+size,true);
  label(8,"WAVE");
  label(12,"fmt ");

  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,1,true);
  view.setUint32(24,24000,true);
  view.setUint32(28,48000,true);
  view.setUint16(32,2,true);
  view.setUint16(34,16,true);

  label(36,"data");
  view.setUint32(40,size,true);

  let offset=44;

  for(const chunk of chunks){
    wav.set(chunk,offset);
    offset+=chunk.length;
  }

  return wav;
}

function encode(bytes:Uint8Array){

  let binary="";

  for(let i=0;i<bytes.length;i+=8192){
    binary+=String.fromCharCode(
      ...bytes.subarray(i,i+8192)
    );
  }

  return btoa(binary);
}

async function speak(text:string,key:string){

  return new Promise<{
    audio:string,
    transcript:string
  }>((resolve,reject)=>{

    const socket=new WebSocket(
      "wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini",
      {
        headers:{
          Authorization:`Bearer ${key}`
        },
        handshakeTimeout:10000
      }
    );

    const chunks:Uint8Array[]=[];

    let total=0;
    let transcript="";
    let finished=false;

    function fail(message:string){

      if(finished)return;

      finished=true;
      clearTimeout(timer);
      socket.terminate();

      reject(new Error(message));
    }

    const timer=setTimeout(
      ()=>fail("Voice generation timed out"),
      35000
    );

    function send(event:unknown){
      socket.send(JSON.stringify(event));
    }

    socket.on("open",()=>{

      send({
        type:"session.update",

        session:{
          type:"realtime",

          instructions:
            "Read the supplied text aloud verbatim. "+
            "Do not add, remove, answer or change anything. "+
            "Use a natural, friendly workplace assistant voice.",

          output_modalities:["audio"],

          audio:{
            output:{
              format:{
                type:"audio/pcm",
                rate:24000
              },
              voice:"marin"
            }
          }
        }
      });
    });

    socket.on("message",raw=>{

      try{

        const event=JSON.parse(raw.toString());

        if(event.type==="session.updated"){

          send({
            type:"conversation.item.create",

            item:{
              type:"message",
              role:"user",
              content:[{
                type:"input_text",
                text:
                  "Read this text exactly as written:\n"+
                  text
              }]
            }
          });

          send({
            type:"response.create"
          });

        }else if(
          event.type==="response.output_audio.delta"
        ){

          const bytes=Uint8Array.from(
            atob(event.delta),
            character=>character.charCodeAt(0)
          );

          total+=bytes.length;

          if(total>3000000){
            fail("Voice response exceeded its size limit");
            return;
          }

          chunks.push(bytes);

        }else if(
          event.type==="response.output_audio_transcript.done"
        ){

          transcript=String(event.transcript||"");

        }else if(event.type==="response.done"){

          if(
            total===0||
            event.response?.status!=="completed"
          ){
            fail("Voice generation was incomplete");
            return;
          }

          if(finished)return;

          finished=true;
          clearTimeout(timer);
          socket.close();

          resolve({
            audio:encode(makeWav(chunks)),
            transcript
          });

        }else if(event.type==="error"){

          fail("OpenAI voice generation failed");
        }

      }catch{

        fail("Invalid audio response");
      }
    });

    socket.on("error",()=>{
      fail("Could not connect to OpenAI voice");
    });

    socket.on("close",()=>{
      if(!finished)fail("Voice connection closed");
    });
  });
}

Deno.serve(async req=>{

  if(req.method==="OPTIONS"){
    return new Response(null,{headers:cors});
  }

  if(req.method!=="POST"){
    return reply(405,{error:"Method not allowed"});
  }

  try{

    const authorization=req.headers.get("Authorization");

    if(!authorization){
      return reply(401,{error:"Sign in first"});
    }

    const client=createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      {
        global:{
          headers:{
            Authorization:authorization
          }
        },
        auth:{
          persistSession:false,
          autoRefreshToken:false
        }
      }
    );

    const {data:auth,error:authError}=
      await client.auth.getUser();

    if(authError||!auth.user){
      return reply(401,{error:"Invalid session"});
    }

    const raw=await req.text();

    if(raw.length>6000){
      return reply(413,{error:"Request too large"});
    }

    const body=JSON.parse(raw);

    const text=String(body.text||"").trim();

    if(
      body.consent!==true||
      !text||
      text.length>1000
    ){
      return reply(400,{error:"Invalid voice request"});
    }

    const {data:allowed,error:limitError}=
      await client.rpc("td_deven_voice_allowed_v1");

    if(limitError||allowed!==true){
      return reply(429,{
        error:"Voice generation temporarily unavailable"
      });
    }

    const key=Deno.env.get("OPENAI_API_KEY");

    if(!key){
      return reply(503,{
        error:"OpenAI configuration is unavailable"
      });
    }

    const result=await speak(text,key);

    return reply(200,result);

  }catch(error){

    console.error("Deven voice generation failed");

    return reply(502,{
      error:"Voice unavailable. Deven can still reply in text."
    });
  }
});
