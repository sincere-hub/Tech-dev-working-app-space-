export async function deliverOperationsPages(db:any) {

    const key = Deno.env.get("TD_OPS_RESEND_KEY");
    const from = Deno.env.get("TD_OPS_MAIL_FROM");

    if (!key || !from) return;

    const {data,error} = await db.rpc("td_ops_claim_mail");

    if (error || !Array.isArray(data)) return;

    await Promise.allSettled(data.map(async page=>{

        let accepted = false;

        try {

            const response = await fetch(
                "https://api.resend.com/emails",
                {
                    method:"POST",

                    headers:{

                        Authorization:"Bearer "+key,

                        "Content-Type":"application/json",

                        "Idempotency-Key":
                            "techdev-incident-"+page.id
                    },

                    body:JSON.stringify({

                        from,

                        to:[page.email],

                        subject:"TechDev on-call incident alert",

                        text:[
                            "You have an incident awaiting acknowledgement.",
                            "Affected service: "+page.service,
                            "Escalation stage: "+page.stage,
                            "Sign in to the official TechDev application to acknowledge the incident."
                        ].join("\n\n")
                    }),

                    redirect:"error",

                    signal:AbortSignal.timeout(6000)
                }
            );

            accepted = response.ok;

            void response.body?.cancel().catch(()=>{});

        } catch {}

        await db.rpc("td_ops_finish_mail",{

            p_id:page.id,

            p_lease:page.mail_lease,

            p_accepted:accepted
        });
    }));
}
