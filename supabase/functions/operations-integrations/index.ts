import {createClient} from "npm:@supabase/supabase-js@2";

const env = (name:string)=>Deno.env.get(name)?.trim() || "";

const headers = {

    "Access-Control-Allow-Origin":"*",

    "Access-Control-Allow-Methods":"POST, OPTIONS",

    "Access-Control-Allow-Headers":
        "authorization, apikey, content-type, x-client-info, x-region",

    "Cache-Control":"no-store"
};

const reply = (status:number,data:unknown)=>
    Response.json(data,{status,headers});

async function getJSON(url:URL,token:string) {

    const response = await fetch(url,{

        headers:{
            Authorization:"Bearer "+token,
            Accept:"application/json"
        },

        redirect:"error",

        signal:AbortSignal.timeout(7000)
    });

    if (!response.ok) {
        throw Error("Provider returned HTTP "+response.status);
    }

    return response.json();
}

async function metric(key:string,label:string,unit:string) {

    const address = env("TD_PROMETHEUS_QUERY_URL");
    const token = env("TD_PROMETHEUS_TOKEN");
    const expression = env(key);

    if (!address || !token || !expression) {

        return {label,unit,status:"not_connected"};
    }

    try {

        const url = new URL(address);

        if (
            url.protocol!=="https:" ||
            url.username ||
            url.password ||
            url.search ||
            url.hash
        ) {
            throw Error("Invalid metrics configuration.");
        }

        url.searchParams.set("query",expression);

        const result = await getJSON(url,token);

        const values = result.data?.result;

        const point = result.data?.resultType==="scalar"

            ? values

            : Array.isArray(values) && values.length===1

                ? values[0].value

                : null;

        const value = Number(point?.[1]);
        const timestamp = Number(point?.[0]);

        if (
            result.status!=="success" ||
            !point ||
            !Number.isFinite(value) ||
            !Number.isFinite(timestamp) ||
            value<0 ||
            value>100
        ) {

            return {label,unit,status:"unavailable"};
        }

        return {

            label,
            unit,

            status:Date.now()-timestamp*1000>300000
                ? "stale":"available",

            value,

            checkedAt:new Date(timestamp*1000).toISOString()
        };

    } catch {

        return {label,unit,status:"unavailable"};
    }
}

async function sentry() {

    const token = env("TD_SENTRY_TOKEN");
    const org = env("TD_SENTRY_ORG");
    const project = env("TD_SENTRY_PROJECT");

    if (!token || !org || !project) {

        return {
            status:"not_connected",
            issues:[]
        };
    }

    try {

        const host = env("TD_SENTRY_HOST") || "sentry.io";

        if (!["sentry.io","us.sentry.io","de.sentry.io"].includes(host)) {
            throw Error("Unsupported Sentry region.");
        }

        const url = new URL(
            "https://"+host+"/api/0/projects/"+
            encodeURIComponent(org)+"/"+
            encodeURIComponent(project)+"/issues/"
        );

        url.searchParams.set("query","is:unresolved");
        url.searchParams.set("limit","20");

        const data = await getJSON(url,token);

        if (!Array.isArray(data)) {

            throw Error("Invalid provider response.");
        }

        return {

            status:"available",

            issues:data.slice(0,20).map(issue=>({

                id:String(issue.id),

                shortId:String(issue.shortId || ""),

                // Keep raw exception messages at the provider.

                title:"Application issue",

                count:issue.count,

                level:issue.level,

                firstSeen:issue.firstSeen,

                lastSeen:issue.lastSeen

            }))
        };

    } catch {

        return {
            status:"unavailable",
            issues:[]
        };
    }
}

function grafana() {

    try {

        const url = new URL(env("TD_GRAFANA_URL"));

        if (
            url.protocol==="https:" &&
            !url.username &&
            !url.password &&
            !url.search &&
            !url.hash
        ) {

            return url.href;
        }

    } catch {}

    return null;
}

Deno.serve(async(req:Request)=>{

    if (req.method==="OPTIONS") {
        return new Response(null,{status:204,headers});
    }

    if (req.method!=="POST") {
        return reply(405,{error:"Use POST."});
    }

    const auth = req.headers.get("Authorization") || "";
    const jwt = /^Bearer (\S+)$/i.exec(auth)?.[1];

    if (!jwt) {
        return reply(401,{error:"Sign in again."});
    }

    try {

        const db = createClient(
            env("SUPABASE_URL"),
            env("SUPABASE_ANON_KEY"),
            {

                global:{headers:{Authorization:auth}},

                auth:{
                    persistSession:false,
                    autoRefreshToken:false
                }
            }
        );

        const {data:{user},error} = await db.auth.getUser(jwt);

        if (error || !user) {
            return reply(401,{error:"Sign in again."});
        }

        const permission = await db.rpc("td_release_is_admin");

        if (permission.data!==true) {
            return reply(403,{error:"Admin access required."});
        }

        const [cpu,memory,issues] = await Promise.all([

            metric("TD_PROM_CPU_QUERY","CPU usage","%"),

            metric("TD_PROM_MEMORY_QUERY","Memory usage","%"),

            sentry()

        ]);

        return reply(200,{

            cpu,
            memory,

            sentry:issues,

            grafana:grafana(),

            checkedAt:new Date().toISOString()
        });

    } catch {

        return reply(502,{
            error:"Monitoring integration request failed."
        });
    }
});
